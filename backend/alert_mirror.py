import time
from typing import List, Optional, Tuple

from models import TelemetryFrame


class AlertMirror:
    """Mirrors firmware protection and load-state alert evaluation for backend telemetry."""

    def __init__(self) -> None:
        self._seq: int = 0
        self._prev_fault: str = "NORMAL"
        self._prev_gate: bool = True
        self._prev_pwrgd: bool = True
        self._had_load_ms: Optional[int] = None
        self._low_load_ms: Optional[int] = None
        self._cutoff_active: bool = False

    def annotate(self, frame: TelemetryFrame) -> TelemetryFrame:
        self._seq += 1
        now = frame.timestamp_ms or int(time.time() * 1000)
        flags: List[str] = []
        event_code = "NONE"
        alert_msg: Optional[str] = None

        f_state = frame.fault_state or "NORMAL"
        th = frame.thresholds

        if f_state == "WAITING_FOR_HARDWARE" or (
            frame.mode == "HARDWARE" and not frame.hardware_connected
        ):
            flags.append("DEVICE_OFFLINE")
            event_code = "DEVICE_OFFLINE"
            alert_msg = frame.hardware_error or "DEVICE_OFFLINE: waiting for telemetry"
            return frame.model_copy(
                update={
                    "seq": self._seq,
                    "event_code": event_code,
                    "alert_flags": flags,
                    "alert_msg": alert_msg,
                }
            )

        if f_state != self._prev_fault:
            if "OVERVOLTAGE" in f_state:
                event_code = "OV_TRIP"
                alert_msg = f"OV_TRIP: VBUS {frame.v_bus_v:.2f} V (limit {th.ov_limit_v:.1f} V) - gate latched OFF"
            elif "UNDERVOLTAGE" in f_state:
                event_code = "UV_TRIP"
                alert_msg = f"UV_TRIP: VBUS {frame.v_bus_v:.2f} V (limit {th.uv_limit_v:.1f} V) - gate latched OFF"
            elif "OVERCURRENT" in f_state:
                event_code = "OC_TRIP"
                alert_msg = f"OC_TRIP: ILOAD {frame.i_load_a:.2f} A (limit {th.oc_limit_a:.1f} A) - gate latched OFF"
            elif "OVERTEMP" in f_state:
                event_code = "THERMAL_TRIP"
                alert_msg = f"THERMAL_TRIP: TEMP {frame.temp_c:.1f} C (limit 85.0 C) - gate latched OFF"
            elif f_state == "NORMAL" and self._prev_fault.startswith("TRIPPED"):
                event_code = "FAULT_RESET"
                alert_msg = "FAULT_RESET: latch cleared - output enabled"
                self._cutoff_active = False
            self._prev_fault = f_state

        if frame.gate_enabled != self._prev_gate:
            if not frame.gate_enabled and f_state == "NORMAL":
                event_code = "GATE_OFF_MANUAL"
                alert_msg = "GATE_OFF_MANUAL: output disabled manually"
                self._cutoff_active = False
            self._prev_gate = frame.gate_enabled

        if frame.gate_enabled and not frame.pwrgd and f_state == "NORMAL":
            flags.append("HW_LATCH_TRIP")
            if self._prev_pwrgd and event_code == "NONE":
                event_code = "HW_LATCH_TRIP"
                alert_msg = "HW_LATCH_TRIP: HS_PG low while gate ON - LM5069 latched OFF"
        self._prev_pwrgd = frame.pwrgd

        if "OVERVOLTAGE" in f_state:
            flags.append("OV_TRIP")
        if "UNDERVOLTAGE" in f_state:
            flags.append("UV_TRIP")
        if "OVERCURRENT" in f_state:
            flags.append("OC_TRIP")
        if frame.gate_enabled and frame.i_load_a >= 0.8 * th.oc_limit_a and frame.i_load_a < th.oc_limit_a:
            flags.append("OC_WARN")
            if event_code == "NONE":
                event_code = "OC_WARN"
                alert_msg = f"OC_WARN: ILOAD {frame.i_load_a:.2f} A (>= 80% of {th.oc_limit_a:.1f} A limit)"

        if frame.temp_c >= 85.0:
            flags.append("THERMAL_TRIP")
            if event_code == "NONE":
                event_code = "THERMAL_TRIP"
                alert_msg = f"THERMAL_TRIP: TEMP {frame.temp_c:.1f} C (limit 85.0 C)"
        elif frame.temp_c >= 60.0:
            flags.append("THERMAL_WARN")
            if event_code == "NONE":
                event_code = "THERMAL_WARN"
                alert_msg = f"THERMAL_WARN: TEMP {frame.temp_c:.1f} C (warn 60.0 C)"

        if frame.gate_enabled and f_state == "NORMAL":
            if frame.i_load_a >= 0.5:
                self._had_load_ms = now
                self._low_load_ms = None
                self._cutoff_active = False
            elif frame.i_load_a < 0.1 and self._had_load_ms is not None:
                if self._low_load_ms is None:
                    self._low_load_ms = now
                elif now - self._low_load_ms > 1000:
                    flags.append("LOAD_OPEN")
                    if not self._cutoff_active:
                        self._cutoff_active = True
                        if event_code == "NONE":
                            event_code = "LOAD_OPEN"
                            alert_msg = f"LOAD_OPEN: ILOAD {frame.i_load_a:.2f} A while gate ON (> 1.0 s)"
        else:
            self._low_load_ms = None

        return frame.model_copy(
            update={
                "seq": self._seq,
                "event_code": event_code,
                "alert_flags": flags,
                "alert_msg": alert_msg,
            }
        )
