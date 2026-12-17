import math
import random
import struct
import time
from typing import Optional

from models import CanFrame, TelemetryFrame, Thresholds


NOMINAL_DEFAULTS = {
    12: {"ov": 15.0, "uv": 9.5, "oc": 10.0, "load_a": 4.2},
    24: {"ov": 30.0, "uv": 18.0, "oc": 10.0, "load_a": 4.6},
    48: {"ov": 58.0, "uv": 38.0, "oc": 10.0, "load_a": 3.8},
}


class BusGuardSimulator:
    """Physics-based DC bus and LM5069 hot-swap protection simulator."""

    def __init__(self) -> None:
        self.nominal_v: float = 24.0
        self.thresholds = Thresholds(ov_limit_v=30.0, uv_limit_v=18.0, oc_limit_a=10.0)
        self.base_load_a: float = 4.6
        self.v_bus_v: float = 24.0
        self.i_load_a: float = 4.6
        self.energy_wh: float = 0.0
        self.temp_c: float = 28.5
        self.ambient_temp_c: float = 25.0

        self.gate_enabled: bool = True
        self.pwrgd: bool = True
        self.fault_state: str = "NORMAL"

        self._injected_fault: Optional[str] = None
        self._fault_ticks_remaining: int = 0
        self._stress_ticks_remaining: int = 0
        self._last_step_ts: float = time.monotonic()
        self._phase: float = 0.0

    def set_nominal_voltage(self, volts: float) -> None:
        v_int = int(round(volts))
        if v_int not in NOMINAL_DEFAULTS:
            return
        self.nominal_v = float(v_int)
        cfg = NOMINAL_DEFAULTS[v_int]
        self.thresholds = Thresholds(
            ov_limit_v=cfg["ov"],
            uv_limit_v=cfg["uv"],
            oc_limit_a=cfg["oc"],
        )
        self.base_load_a = cfg["load_a"]
        self.v_bus_v = self.nominal_v
        self._injected_fault = None
        self._fault_ticks_remaining = 0

    def set_gate(self, enabled: bool) -> None:
        if enabled and self.fault_state != "NORMAL":
            # Cannot re-enable gate while LM5069 fault is latched
            return
        self.gate_enabled = enabled
        self.pwrgd = enabled and (self.fault_state == "NORMAL")
        if not enabled:
            self.i_load_a = 0.0

    def reset_fault(self) -> None:
        self.fault_state = "NORMAL"
        self._injected_fault = None
        self._fault_ticks_remaining = 0
        self.v_bus_v = self.nominal_v
        self.gate_enabled = True
        self.pwrgd = True

    def update_thresholds(self, ov_limit_v: float, uv_limit_v: float, oc_limit_a: float) -> None:
        self.thresholds = Thresholds(
            ov_limit_v=round(ov_limit_v, 2),
            uv_limit_v=round(uv_limit_v, 2),
            oc_limit_a=round(oc_limit_a, 2),
        )

    def inject_fault(self, fault_type: str) -> None:
        if fault_type in ("OVERCURRENT", "UNDERVOLTAGE", "OVERVOLTAGE"):
            self._injected_fault = fault_type
            self._fault_ticks_remaining = 4  # ~160ms transient before/during trip
        elif fault_type == "INRUSH":
            self._injected_fault = "INRUSH"
            self._fault_ticks_remaining = 10  # ~400ms capacitive/motor inrush pulse
        elif fault_type == "THERMAL_STRESS":
            self._stress_ticks_remaining = 150  # ~6s heavy load thermal climb

    def _pack_can_frame(self, v_bus: float, i_load: float, power_w: float, temp_c: float) -> CanFrame:
        # Exact Page 5 PDF layout (16-byte CAN-FD ID 0x120):
        # Bytes 0..1: VBUS (mV, uint16), Bytes 2..5: ILOAD (mA, int32),
        # Bytes 6..9: POWER (mW, uint32), Bytes 10..11: TEMP (0.1 C, int16),
        # Byte 12: status (bit0: gate, bit1: pwrgd, bits4..7: fault_code)
        v_mv = max(0, min(65535, int(round(v_bus * 1000))))
        i_ma = int(round(i_load * 1000))
        p_mw = max(0, int(round(power_w * 1000)))
        t_x10 = max(-32768, min(32767, int(round(temp_c * 10))))

        fault_code = 0
        if "OVERCURRENT" in self.fault_state:
            fault_code = 1
        elif "OVERVOLTAGE" in self.fault_state:
            fault_code = 2
        elif "UNDERVOLTAGE" in self.fault_state:
            fault_code = 3

        status_byte = (
            (1 if self.gate_enabled else 0)
            | ((1 if self.pwrgd else 0) << 1)
            | ((fault_code & 0x0F) << 4)
        )

        payload = struct.pack(">HiIhB3x", v_mv, i_ma, p_mw, t_x10, status_byte)
        data_hex = " ".join(f"{b:02X}" for b in payload)
        return CanFrame(id="0x120", dlc=16, data_hex=data_hex)

    def step(self) -> TelemetryFrame:
        now_mono = time.monotonic()
        dt = max(0.001, min(0.2, now_mono - self._last_step_ts))
        self._last_step_ts = now_mono
        self._phase += dt * 2.0 * math.pi * 1.8

        # Realistic switching ripple & load variation
        v_ripple = 0.08 * math.sin(self._phase) + 0.03 * math.sin(self._phase * 3.7) + random.gauss(0.0, 0.02)
        i_ripple = 0.14 * math.sin(self._phase * 0.65) + 0.05 * math.cos(self._phase * 2.3) + random.gauss(0.0, 0.03)

        v_bus = self.nominal_v + v_ripple
        if self.gate_enabled and self.fault_state == "NORMAL":
            active_base = self.base_load_a
            if self._stress_ticks_remaining > 0:
                active_base = max(self.base_load_a, self.thresholds.oc_limit_a * 0.86)
                self._stress_ticks_remaining -= 1
            i_load = max(0.05, active_base + i_ripple)
        else:
            i_load = 0.0
            self._stress_ticks_remaining = 0

        # Apply transient fault / event injection if active
        if self._injected_fault and self._fault_ticks_remaining > 0:
            if self._injected_fault == "OVERVOLTAGE":
                v_bus = self.thresholds.ov_limit_v + 2.8 + random.uniform(0.0, 0.6)
            elif self._injected_fault == "UNDERVOLTAGE":
                v_bus = max(1.0, self.thresholds.uv_limit_v - 3.2 - random.uniform(0.0, 0.5))
            elif self._injected_fault == "OVERCURRENT" and self.gate_enabled:
                i_load = self.thresholds.oc_limit_a + 3.4 + random.uniform(0.0, 0.8)
            elif self._injected_fault == "INRUSH" and self.gate_enabled:
                # Decaying inrush current envelope (peaks near 90% of OC limit)
                progress = (10 - self._fault_ticks_remaining) / 10.0
                peak = self.thresholds.oc_limit_a * 0.92
                i_load = self.base_load_a + (peak - self.base_load_a) * math.exp(-2.2 * progress)
                v_bus -= 0.65 * math.exp(-2.2 * progress)
            self._fault_ticks_remaining -= 1
            if self._fault_ticks_remaining <= 0:
                self._injected_fault = None

        # LM5069 hardware protection latching
        if self.gate_enabled and self.fault_state == "NORMAL":
            if v_bus > self.thresholds.ov_limit_v:
                self.fault_state = "TRIPPED: OVERVOLTAGE"
                self.gate_enabled = False
                self.pwrgd = False
                i_load = 0.0
            elif v_bus < self.thresholds.uv_limit_v:
                self.fault_state = "TRIPPED: UNDERVOLTAGE"
                self.gate_enabled = False
                self.pwrgd = False
                i_load = 0.0
            elif i_load > self.thresholds.oc_limit_a:
                self.fault_state = "TRIPPED: OVERCURRENT"
                self.gate_enabled = False
                self.pwrgd = False
                i_load = 0.0

        self.v_bus_v = round(v_bus, 2)
        self.i_load_a = round(i_load, 2)
        power_w = round(self.v_bus_v * self.i_load_a, 2)

        # Energy integration (Wh)
        self.energy_wh = round(self.energy_wh + power_w * (dt / 3600.0), 4)

        # Thermal model: steady-state rise proportional to I^2
        target_temp = self.ambient_temp_c + 0.55 * (self.i_load_a ** 2) + (1.2 if self.gate_enabled else 0.0)
        tau = 6.0  # thermal time constant (s)
        self.temp_c = round(self.temp_c + (target_temp - self.temp_c) * (dt / tau), 2)

        can_frame = self._pack_can_frame(self.v_bus_v, self.i_load_a, power_w, self.temp_c)

        return TelemetryFrame(
            timestamp_ms=int(time.time() * 1000),
            mode="SIMULATOR",
            nominal_voltage_v=self.nominal_v,
            v_bus_v=self.v_bus_v,
            i_load_a=self.i_load_a,
            power_w=power_w,
            energy_wh=round(self.energy_wh, 3),
            temp_c=self.temp_c,
            gate_enabled=self.gate_enabled,
            pwrgd=self.pwrgd,
            fault_state=self.fault_state,
            thresholds=self.thresholds,
            can_frame=can_frame,
            hardware_connected=False,
            hardware_error=None,
        )
