import json
import os
import socket
import struct
import threading
import time
from typing import Any, Dict, List, Optional

from models import CanFrame, TelemetryFrame, Thresholds
from simulator import BusGuardSimulator

try:
    import serial
    import serial.tools.list_ports
except ImportError:
    serial = None  # type: ignore

try:
    import can
except ImportError:
    can = None  # type: ignore


class HardwareBridge:
    """Adapter for STM32G431 over ST-LINK RTT (TCP), Windows CAN-FD, USB-UART, or Virtual HIL."""

    def __init__(self) -> None:
        self.connected: bool = False
        self.transport: Optional[str] = None
        self.last_error: Optional[str] = None
        self._serial_conn: Any = None
        self._can_bus: Any = None
        self._can_classic: bool = False
        self._rtt_sock: Optional[socket.socket] = None
        self._rtt_host: str = os.getenv("RTT_HOST", "127.0.0.1")
        self._rtt_port: int = int(os.getenv("RTT_PORT", "19021"))
        self._rtt_stop = threading.Event()
        self._rtt_thread: Optional[threading.Thread] = None
        self._rtt_lock = threading.Lock()
        self._thresholds = Thresholds()
        self._energy_wh: float = 0.0
        self._last_frame: Optional[TelemetryFrame] = None
        self._last_event_burst: Optional[str] = None
        self._virtual_stm32 = BusGuardSimulator()

    @staticmethod
    def list_serial_ports() -> List[Dict[str, str]]:
        if serial is None:
            return []
        return [
            {"device": p.device, "description": p.description or ""}
            for p in serial.tools.list_ports.comports()
        ]

    def _parse_json_telemetry(self, raw_line: str, transport_label: str) -> Optional[TelemetryFrame]:
        if not raw_line.startswith("{"):
            return None
        payload = json.loads(raw_line)
        v_bus = float(payload.get("v_bus_v", 0.0))
        i_load = float(payload.get("i_load_a", 0.0))
        power = float(payload.get("power_w", round(v_bus * i_load, 2)))
        temp_c = float(payload.get("temp_c", 25.0))
        gate_en = bool(payload.get("gate_enabled", False))
        pwrgd = bool(payload.get("pwrgd", False))
        fault_state = str(payload.get("fault_state", "NORMAL"))

        data_hex = payload.get("data_hex")
        if not data_hex:
            v_mv = max(0, min(65535, int(round(v_bus * 1000))))
            i_ma = int(round(i_load * 1000))
            p_mw = max(0, int(round(power * 1000)))
            t_x10 = max(-32768, min(32767, int(round(temp_c * 10))))
            fault_code = 0
            if "OVERCURRENT" in fault_state:
                fault_code = 1
            elif "OVERVOLTAGE" in fault_state:
                fault_code = 2
            elif "UNDERVOLTAGE" in fault_state:
                fault_code = 3
            status = (1 if gate_en else 0) | ((1 if pwrgd else 0) << 1) | ((fault_code & 0x0F) << 4)
            raw_bytes = struct.pack(">HiIhB3x", v_mv, i_ma, p_mw, t_x10, status)
            data_hex = " ".join(f"{b:02X}" for b in raw_bytes)

        return TelemetryFrame(
            timestamp_ms=int(time.time() * 1000),
            mode="HARDWARE",
            v_bus_v=v_bus,
            i_load_a=i_load,
            power_w=power,
            energy_wh=float(payload.get("energy_wh", self._energy_wh)),
            temp_c=temp_c,
            gate_enabled=gate_en,
            pwrgd=pwrgd,
            fault_state=fault_state,
            thresholds=self._thresholds,
            can_frame=CanFrame(id="0x120", dlc=16, data_hex=data_hex),
            hardware_connected=True,
            hardware_transport=transport_label,
            hardware_error=None,
        )

    def _rtt_tcp_loop(self) -> None:
        buf = bytearray()
        while not self._rtt_stop.is_set():
            sock: Optional[socket.socket] = None
            try:
                sock = socket.create_connection((self._rtt_host, self._rtt_port), timeout=2.0)
                sock.settimeout(0.2)
                with self._rtt_lock:
                    self._rtt_sock = sock
                    self.connected = True
                    self.last_error = None

                while not self._rtt_stop.is_set():
                    try:
                        chunk = sock.recv(2048)
                        if not chunk:
                            raise ConnectionResetError("RTT TCP stream closed")
                        buf.extend(chunk)
                        while b"\n" in buf:
                            idx = buf.index(b"\n")
                            line = buf[:idx].decode("utf-8", errors="ignore").strip()
                            del buf[: idx + 1]
                            frame = self._parse_json_telemetry(
                                line, f"STLINK_RTT ({self._rtt_host}:{self._rtt_port})"
                            )
                            if frame is not None:
                                with self._rtt_lock:
                                    self._last_frame = frame
                    except socket.timeout:
                        continue
            except Exception as exc:
                with self._rtt_lock:
                    self._rtt_sock = None
                    self.connected = False
                    self.last_error = f"RTT TCP offline ({self._rtt_host}:{self._rtt_port}): {exc}"
                buf.clear()
                if not self._rtt_stop.is_set():
                    self._rtt_stop.wait(1.5)
            finally:
                if sock is not None:
                    try:
                        sock.close()
                    except Exception:
                        pass

    def _start_rtt_tcp(self, host: Optional[str] = None, port: Optional[int] = None) -> bool:
        self._rtt_host = host or os.getenv("RTT_HOST", "127.0.0.1")
        self._rtt_port = int(port or os.getenv("RTT_PORT", "19021"))
        self.transport = "STLINK_RTT"
        self._rtt_stop.clear()

        # Quick initial probe so immediate API status reflects availability
        try:
            probe = socket.create_connection((self._rtt_host, self._rtt_port), timeout=0.6)
            probe.close()
            self.connected = True
            self.last_error = None
        except Exception as exc:
            self.connected = False
            self.last_error = f"RTT TCP offline ({self._rtt_host}:{self._rtt_port}): {exc}"

        self._rtt_thread = threading.Thread(target=self._rtt_tcp_loop, daemon=True)
        self._rtt_thread.start()
        return self.connected

    def _build_can_kwargs(
        self,
        interface: str,
        channel: str,
        bitrate: int,
        data_bitrate: int,
        classic: bool,
    ) -> Dict[str, Any]:
        extra: Dict[str, Any] = {}
        raw_cfg = os.getenv("CAN_CONFIG", "").strip()
        if raw_cfg:
            try:
                parsed = json.loads(raw_cfg)
                if isinstance(parsed, dict):
                    extra = parsed
            except json.JSONDecodeError:
                pass

        kwargs: Dict[str, Any] = {"interface": interface, "channel": channel}

        if interface == "slcan":
            kwargs["bitrate"] = bitrate
            if not classic and "data_bitrate" in extra:
                kwargs["data_bitrate"] = extra["data_bitrate"]
        elif interface == "candle":
            kwargs["fd"] = not classic
            kwargs["bitrate"] = bitrate
            kwargs["ignore_config"] = True
            if not classic:
                kwargs["data_bitrate"] = data_bitrate
        elif interface == "pcan":
            if classic:
                kwargs["fd"] = False
                kwargs["bitrate"] = bitrate
            else:
                # PCAN FD requires f_clock_mhz + explicit nom_*/data_* timing kwargs instead of bitrate=
                kwargs["fd"] = True
                kwargs["f_clock_mhz"] = 80
                kwargs["nom_brp"] = 2
                kwargs["nom_tseg1"] = 63
                kwargs["nom_tseg2"] = 16
                kwargs["nom_sjw"] = 16
                kwargs["data_brp"] = 2
                kwargs["data_tseg1"] = 15
                kwargs["data_tseg2"] = 4
                kwargs["data_sjw"] = 4
        elif interface == "kvaser":
            kwargs["fd"] = not classic
            kwargs["bitrate"] = bitrate
            if not classic:
                kwargs["data_bitrate"] = data_bitrate
        else:
            kwargs["fd"] = not classic
            kwargs["bitrate"] = bitrate

        kwargs.update(extra)
        return kwargs

    def connect(
        self,
        transport: str = "STLINK_RTT",
        port: Optional[str] = None,
        baudrate: int = 115200,
        can_interface: Optional[str] = None,
        can_channel: Optional[str] = None,
        rtt_host: Optional[str] = None,
        rtt_port: Optional[int] = None,
    ) -> bool:
        self.disconnect()
        self.last_error = None

        if transport == "VIRTUAL":
            self.connected = True
            self.transport = "VIRTUAL_STM32G431"
            return True

        if transport == "STLINK_RTT":
            return self._start_rtt_tcp(host=rtt_host, port=rtt_port)

        if transport == "AUTO":
            if self._start_rtt_tcp(host=rtt_host, port=rtt_port):
                return True
            self.disconnect()
            if port and serial is not None:
                try:
                    self._serial_conn = serial.Serial(port=port, baudrate=baudrate, timeout=0.02)
                    self.connected = True
                    self.transport = "SERIAL"
                    return True
                except Exception as exc:
                    self.last_error = f"Serial failed on {port}: {exc}"
            self.connected = True
            self.transport = "VIRTUAL_STM32G431"
            self.last_error = None
            return True

        if transport == "SERIAL" and port and serial is not None:
            try:
                self._serial_conn = serial.Serial(port=port, baudrate=baudrate, timeout=0.02)
                self.connected = True
                self.transport = "SERIAL"
                return True
            except Exception as exc:
                self.last_error = f"Serial connection failed on {port}: {exc}"
                return False

        if transport == "CAN":
            if can is None:
                self.last_error = "python-can is not installed."
                return False
            iface = (can_interface or os.getenv("CAN_INTERFACE", "slcan")).strip().lower()
            chan = (can_channel or os.getenv("CAN_CHANNEL", "COM3")).strip()
            bitrate = int(os.getenv("CAN_BITRATE", "500000"))
            data_bitrate = int(os.getenv("CAN_DATA_BITRATE", "2000000"))
            self._can_classic = os.getenv("CAN_CLASSIC", "false").lower() in ("1", "true", "yes")
            kwargs = self._build_can_kwargs(iface, chan, bitrate, data_bitrate, self._can_classic)
            try:
                self._can_bus = can.interface.Bus(**kwargs)
                self.connected = True
                self.transport = "CAN"
                return True
            except Exception as exc:
                self.last_error = f"CAN ({iface}:{chan}) failed: {exc}"
                return False

        self.last_error = f"Unsupported transport: {transport}"
        return False

    def disconnect(self) -> None:
        self._rtt_stop.set()
        if self._rtt_thread is not None:
            self._rtt_thread.join(timeout=0.5)
            self._rtt_thread = None
        with self._rtt_lock:
            if self._rtt_sock is not None:
                try:
                    self._rtt_sock.close()
                except Exception:
                    pass
                self._rtt_sock = None
        if self._serial_conn is not None:
            try:
                self._serial_conn.close()
            except Exception:
                pass
            self._serial_conn = None
        if self._can_bus is not None:
            try:
                self._can_bus.shutdown()
            except Exception:
                pass
            self._can_bus = None
        self.connected = False
        self.transport = None

    def send_command(self, cmd: Dict[str, Any]) -> None:
        if cmd.get("cmd") == "UPDATE_THRESHOLDS":
            self._thresholds = Thresholds(
                ov_limit_v=float(cmd.get("ov_limit_v", self._thresholds.ov_limit_v)),
                uv_limit_v=float(cmd.get("uv_limit_v", self._thresholds.uv_limit_v)),
                oc_limit_a=float(cmd.get("oc_limit_a", self._thresholds.oc_limit_a)),
            )

        if self.transport == "VIRTUAL_STM32G431":
            name = cmd.get("cmd")
            if name == "SET_GATE":
                self._virtual_stm32.set_gate(bool(cmd.get("enabled", True)))
            elif name == "RESET_FAULT":
                self._virtual_stm32.reset_fault()
            elif name == "UPDATE_THRESHOLDS":
                self._virtual_stm32.update_thresholds(
                    ov_limit_v=self._thresholds.ov_limit_v,
                    uv_limit_v=self._thresholds.uv_limit_v,
                    oc_limit_a=self._thresholds.oc_limit_a,
                )
            elif name == "SET_NOMINAL_VOLTAGE":
                self._virtual_stm32.set_nominal_voltage(float(cmd.get("volts", 24)))
            elif name == "INJECT_FAULT":
                self._virtual_stm32.inject_fault(str(cmd.get("type", "")))
            return

        if self.transport == "STLINK_RTT":
            with self._rtt_lock:
                if self._rtt_sock is not None:
                    try:
                        self._rtt_sock.sendall((json.dumps(cmd) + "\n").encode("utf-8"))
                    except Exception as exc:
                        self.last_error = f"RTT send error: {exc}"
            return

        if self.transport == "SERIAL" and self._serial_conn is not None:
            try:
                self._serial_conn.write((json.dumps(cmd) + "\n").encode("utf-8"))
            except Exception as exc:
                self.last_error = str(exc)
        elif self.transport == "CAN" and self._can_bus is not None and can is not None:
            try:
                cmd_name = cmd.get("cmd", "")
                if cmd_name == "SET_GATE":
                    data = struct.pack(">BB6x", 0x01, 1 if cmd.get("enabled") else 0)
                elif cmd_name == "RESET_FAULT":
                    data = struct.pack(">B7x", 0x02)
                elif cmd_name == "UPDATE_THRESHOLDS":
                    ov_mv = max(0, min(65535, int(round(self._thresholds.ov_limit_v * 1000))))
                    uv_mv = max(0, min(65535, int(round(self._thresholds.uv_limit_v * 1000))))
                    oc_ma = max(0, min(65535, int(round(self._thresholds.oc_limit_a * 1000))))
                    data = struct.pack(">BHHHx", 0x03, ov_mv, uv_mv, oc_ma)
                else:
                    return
                arb_id = 0x123 if self._can_classic else 0x121
                msg = can.Message(
                    arbitration_id=arb_id,
                    data=data,
                    is_extended_id=False,
                    is_fd=not self._can_classic,
                )
                self._can_bus.send(msg)
            except Exception as exc:
                self.last_error = str(exc)

    def _decode_can_message(self, msg: Any, now_ms: int) -> Optional[TelemetryFrame]:
        fault_map = {
            0: "NORMAL",
            1: "TRIPPED: OVERCURRENT",
            2: "TRIPPED: OVERVOLTAGE",
            3: "TRIPPED: UNDERVOLTAGE",
        }
        if msg.arbitration_id == 0x122 and len(msg.data) >= 2:
            code = msg.data[0]
            self._last_event_burst = f"CAN_EVENT_0x122: code={code}"
            return None

        if msg.arbitration_id != 0x120:
            return None

        hex_str = " ".join(f"{b:02X}" for b in msg.data)
        if not self._can_classic and len(msg.data) >= 13:
            v_mv, i_ma, p_mw, t_x10, status = struct.unpack(">HiIhB", bytes(msg.data[:13]))
            v_bus = round(v_mv / 1000.0, 2)
            i_load = round(i_ma / 1000.0, 2)
            power = round(p_mw / 1000.0, 2)
            temp_c = round(t_x10 / 10.0, 2)
        elif len(msg.data) >= 8:
            # Classic CAN 8-byte compact frame: V(mV uint16), I(10mA int16), T(0.1C int16), status(uint8)
            v_mv, i_10ma, t_x10, status, _ = struct.unpack(">HhhBB", bytes(msg.data[:8]))
            v_bus = round(v_mv / 1000.0, 2)
            i_load = round(i_10ma / 100.0, 2)
            power = round(v_bus * i_load, 2)
            temp_c = round(t_x10 / 10.0, 2)
        else:
            return None

        gate_en = bool(status & 0x01)
        pwrgd = bool(status & 0x02)
        fault_code = (status >> 4) & 0x0F
        label = "CAN_CLASSIC (ISO1044BD)" if self._can_classic else "CAN-FD (ISO1044BD)"

        return TelemetryFrame(
            timestamp_ms=now_ms,
            mode="HARDWARE",
            v_bus_v=v_bus,
            i_load_a=i_load,
            power_w=power,
            energy_wh=round(self._energy_wh, 3),
            temp_c=temp_c,
            gate_enabled=gate_en,
            pwrgd=pwrgd,
            fault_state=fault_map.get(fault_code, "FAULT"),
            thresholds=self._thresholds,
            can_frame=CanFrame(id="0x120", dlc=len(msg.data), data_hex=hex_str),
            hardware_connected=True,
            hardware_transport=label,
            hardware_error=None,
        )

    def read_frame(self) -> TelemetryFrame:
        now_ms = int(time.time() * 1000)

        if self.connected and self.transport == "VIRTUAL_STM32G431":
            sim_frame = self._virtual_stm32.step()
            return sim_frame.model_copy(
                update={
                    "mode": "HARDWARE",
                    "hardware_connected": True,
                    "hardware_transport": "VIRTUAL_STM32G431 (FDCAN1 0x120)",
                    "hardware_error": None,
                }
            )

        if self.transport == "STLINK_RTT":
            with self._rtt_lock:
                if self.connected and self._last_frame is not None:
                    return self._last_frame.model_copy(update={"timestamp_ms": now_ms})

        if self.connected and self.transport == "SERIAL" and self._serial_conn is not None:
            try:
                if self._serial_conn.in_waiting > 0:
                    raw = self._serial_conn.readline().decode("utf-8", errors="ignore").strip()
                    frame = self._parse_json_telemetry(raw, "SERIAL (VCP)")
                    if frame is not None:
                        self._last_frame = frame
                        return frame
            except Exception as exc:
                self.last_error = f"Serial read error: {exc}"

        if self.connected and self.transport == "CAN" and self._can_bus is not None:
            try:
                msg = self._can_bus.recv(timeout=0.005)
                if msg is not None:
                    frame = self._decode_can_message(msg, now_ms)
                    if frame is not None:
                        self._last_frame = frame
                        return frame
            except Exception as exc:
                self.last_error = f"CAN read error: {exc}"

        if self._last_frame is not None and self.connected:
            return self._last_frame.model_copy(update={"timestamp_ms": now_ms})

        return TelemetryFrame(
            timestamp_ms=now_ms,
            mode="HARDWARE",
            v_bus_v=0.0,
            i_load_a=0.0,
            power_w=0.0,
            energy_wh=0.0,
            temp_c=25.0,
            gate_enabled=False,
            pwrgd=False,
            fault_state="WAITING_FOR_HARDWARE",
            thresholds=self._thresholds,
            can_frame=CanFrame(id="0x120", dlc=16, data_hex="00 " * 15 + "00"),
            hardware_connected=self.connected,
            hardware_transport=self.transport,
            hardware_error=self.last_error,
        )
