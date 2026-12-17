from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class Thresholds(BaseModel):
    ov_limit_v: float = Field(default=36.0, gt=0)
    uv_limit_v: float = Field(default=9.0, ge=0)
    oc_limit_a: float = Field(default=10.0, gt=0)


class CanFrame(BaseModel):
    id: str = "0x120"
    dlc: int = 16
    data_hex: str


class TelemetryFrame(BaseModel):
    timestamp_ms: int
    seq: int = 0
    mode: Literal["SIMULATOR", "HARDWARE"]
    nominal_voltage_v: float = 24.0
    v_bus_v: float
    i_load_a: float
    power_w: float
    energy_wh: float
    temp_c: float
    gate_enabled: bool
    pwrgd: bool
    fault_state: str
    event_code: str = "NONE"
    alert_flags: List[str] = Field(default_factory=list)
    alert_msg: Optional[str] = None
    thresholds: Thresholds
    can_frame: CanFrame
    hardware_connected: bool = False
    hardware_transport: Optional[str] = None
    hardware_error: Optional[str] = None


class ModeRequest(BaseModel):
    mode: Literal["SIMULATOR", "HARDWARE"]
    transport: Literal["AUTO", "VIRTUAL", "SERIAL", "CAN", "STLINK_RTT"] = "STLINK_RTT"
    port: Optional[str] = None
    baudrate: int = 115200
    can_interface: Optional[str] = None
    can_channel: Optional[str] = None
    rtt_host: Optional[str] = None
    rtt_port: Optional[int] = None
