import json
import os
import time
from typing import Callable, Optional

try:
    import paho.mqtt.client as mqtt
except ImportError:
    mqtt = None  # type: ignore


class MqttCloudBridge:
    """Optional MQTT/TLS publisher bridge pushing BusGuard telemetry & alerts to a cloud broker."""

    def __init__(self, on_command: Callable[[dict], None]) -> None:
        self.host: str = os.getenv("MQTT_HOST", "").strip()
        self.port: int = int(os.getenv("MQTT_PORT", "8883"))
        self.username: str = os.getenv("MQTT_USERNAME", "").strip()
        self.password: str = os.getenv("MQTT_PASSWORD", "")
        self.device_id: str = os.getenv("DEVICE_ID", "busguard-01").strip() or "busguard-01"
        self.on_command = on_command
        self.client: Optional[object] = None
        self.connected: bool = False

    def start(self) -> bool:
        if not self.host or mqtt is None:
            return False

        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"busguard-gw-{self.device_id}")
        if self.username:
            client.username_pw_set(self.username, self.password)
        client.tls_set()

        status_topic = f"busguard/{self.device_id}/status"
        cmd_topic = f"busguard/{self.device_id}/cmd"
        client.will_set(status_topic, payload="offline", qos=1, retain=True)

        def _on_connect(cl, userdata, flags, reason_code, properties=None):
            self.connected = (reason_code == 0)
            if self.connected:
                cl.publish(status_topic, payload="online", qos=1, retain=True)
                cl.subscribe(cmd_topic, qos=1)

        def _on_disconnect(cl, userdata, flags, reason_code, properties=None):
            self.connected = False

        def _on_message(cl, userdata, msg):
            try:
                data = json.loads(msg.payload.decode("utf-8"))
                if isinstance(data, dict):
                    self.on_command(data)
            except Exception:
                pass

        client.on_connect = _on_connect
        client.on_disconnect = _on_disconnect
        client.on_message = _on_message

        try:
            client.connect_async(self.host, self.port, keepalive=30)
            client.loop_start()
            self.client = client
            return True
        except Exception:
            return False

    def stop(self) -> None:
        if self.client is not None:
            try:
                self.client.publish(f"busguard/{self.device_id}/status", payload="offline", qos=1, retain=True)
                self.client.loop_stop()
                self.client.disconnect()
            except Exception:
                pass
            self.client = None
        self.connected = False

    def publish_frame(
        self,
        frame_json: str,
        event_code: str = "NONE",
        alert_msg: Optional[str] = None,
    ) -> None:
        if self.client is None or not self.connected:
            return
        try:
            self.client.publish(f"busguard/{self.device_id}/telemetry", payload=frame_json, qos=0)
            if event_code != "NONE" and alert_msg:
                sev = "CRITICAL" if "TRIP" in event_code or "OFFLINE" in event_code else (
                    "WARNING" if "WARN" in event_code or "OPEN" in event_code else "INFO"
                )
                alert = {
                    "timestamp_ms": int(time.time() * 1000),
                    "code": event_code,
                    "severity": sev,
                    "message": alert_msg,
                }
                self.client.publish(
                    f"busguard/{self.device_id}/alerts",
                    payload=json.dumps(alert),
                    qos=1,
                )
        except Exception:
            pass
