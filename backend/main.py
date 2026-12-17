import asyncio
import json
from typing import Literal, Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from alert_mirror import AlertMirror
from hardware_bridge import HardwareBridge
from models import ModeRequest
from mqtt_bridge import MqttCloudBridge
from simulator import BusGuardSimulator

app = FastAPI(title="BusGuard Telemetry & Protection API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

simulator = BusGuardSimulator()
hardware_bridge = HardwareBridge()
alert_mirror = AlertMirror()
active_mode: Literal["SIMULATOR", "HARDWARE"] = "SIMULATOR"
connected_clients: Set[WebSocket] = set()


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "mode": active_mode,
        "hardware_connected": hardware_bridge.connected,
        "transport": hardware_bridge.transport,
        "clients": len(connected_clients),
    }


@app.get("/api/mode")
def get_mode():
    return {
        "mode": active_mode,
        "hardware_connected": hardware_bridge.connected,
        "hardware_error": hardware_bridge.last_error,
        "transport": hardware_bridge.transport,
    }


@app.post("/api/mode")
def set_mode(req: ModeRequest):
    global active_mode
    active_mode = req.mode
    if req.mode == "HARDWARE":
        hardware_bridge.connect(
            transport=req.transport,
            port=req.port,
            baudrate=req.baudrate,
            can_interface=req.can_interface,
            can_channel=req.can_channel,
            rtt_host=req.rtt_host,
            rtt_port=req.rtt_port,
        )
    else:
        hardware_bridge.disconnect()

    return {
        "mode": active_mode,
        "hardware_connected": hardware_bridge.connected,
        "hardware_error": hardware_bridge.last_error,
        "transport": hardware_bridge.transport,
    }


@app.get("/api/hardware/ports")
def list_ports():
    return {"ports": HardwareBridge.list_serial_ports()}


def handle_inbound_command(payload: dict) -> None:
    global active_mode
    cmd = payload.get("cmd")

    if cmd == "SET_MODE":
        mode = payload.get("mode", "SIMULATOR")
        if mode in ("SIMULATOR", "HARDWARE"):
            active_mode = mode
            if mode == "HARDWARE":
                hardware_bridge.connect(
                    transport=payload.get("transport", "STLINK_RTT"),
                    port=payload.get("port"),
                )
            else:
                hardware_bridge.disconnect()
        return

    if active_mode == "HARDWARE":
        hardware_bridge.send_command(payload)
        return

    if cmd == "SET_GATE":
        simulator.set_gate(bool(payload.get("enabled", True)))
    elif cmd == "RESET_FAULT":
        simulator.reset_fault()
    elif cmd == "UPDATE_THRESHOLDS":
        simulator.update_thresholds(
            ov_limit_v=float(payload.get("ov_limit_v", simulator.thresholds.ov_limit_v)),
            uv_limit_v=float(payload.get("uv_limit_v", simulator.thresholds.uv_limit_v)),
            oc_limit_a=float(payload.get("oc_limit_a", simulator.thresholds.oc_limit_a)),
        )
    elif cmd == "SET_NOMINAL_VOLTAGE":
        simulator.set_nominal_voltage(float(payload.get("volts", 24)))
    elif cmd == "INJECT_FAULT":
        simulator.inject_fault(str(payload.get("type", "")))


@app.websocket("/ws/telemetry")
async def telemetry_websocket(websocket: WebSocket):
    await websocket.accept()
    connected_clients.add(websocket)

    async def receiver() -> None:
        try:
            while True:
                raw = await websocket.receive_text()
                try:
                    data = json.loads(raw)
                    if isinstance(data, dict):
                        if data.get("cmd") == "PING":
                            await websocket.send_text(
                                json.dumps(
                                    {
                                        "type": "PONG",
                                        "client_ts": data.get("client_ts"),
                                        "mode": active_mode,
                                    }
                                )
                            )
                        else:
                            handle_inbound_command(data)
                except json.JSONDecodeError:
                    pass
        except WebSocketDisconnect:
            pass

    async def sender() -> None:
        try:
            while True:
                raw_frame = simulator.step() if active_mode == "SIMULATOR" else hardware_bridge.read_frame()
                frame = alert_mirror.annotate(raw_frame)
                payload_str = frame.model_dump_json()
                mqtt_bridge.publish_frame(
                    payload_str,
                    event_code=frame.event_code,
                    alert_msg=frame.alert_msg,
                )
                await websocket.send_text(payload_str)
                await asyncio.sleep(0.04)
        except WebSocketDisconnect:
            pass

    recv_task = asyncio.create_task(receiver())
    send_task = asyncio.create_task(sender())
    try:
        done, pending = await asyncio.wait(
            [recv_task, send_task],
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
    finally:
        connected_clients.discard(websocket)


mqtt_bridge = MqttCloudBridge(on_command=handle_inbound_command)


@app.on_event("startup")
def on_startup() -> None:
    mqtt_bridge.start()


@app.on_event("shutdown")
def on_shutdown() -> None:
    hardware_bridge.disconnect()
    mqtt_bridge.stop()
