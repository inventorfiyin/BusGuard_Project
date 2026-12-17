# BusGuard Backend

FastAPI WebSocket telemetry server, hardware bridge (`STLINK_RTT` / Windows `CAN-FD` / `USB-UART`), and optional TLS MQTT cloud forwarder.

## Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8001
```

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `RTT_HOST` | `127.0.0.1` | Host for `pyocd rtt` TCP server |
| `RTT_PORT` | `19021` | TCP port for `STLINK_RTT` |
| `CAN_INTERFACE` | `slcan` | `slcan` \| `candle` \| `pcan` \| `kvaser` |
| `CAN_CHANNEL` | `COM3` | Adapter channel (`COMx`, `PCAN_USBBUS1`, `0`) |
| `CAN_BITRATE` | `500000` | Nominal CAN arbitration bitrate |
| `CAN_DATA_BITRATE` | `2000000` | CAN-FD data phase bitrate |
| `CAN_CLASSIC` | `false` | Set `true` for 8-byte Classic CAN (`0x120`/`0x123`) |
| `CAN_CONFIG` | *(empty)* | Optional JSON dict merged into `can.interface.Bus()` |
| `MQTT_HOST` | *(empty)* | TLS broker hostname (enables cloud bridge when set) |
| `MQTT_PORT` | `8883` | MQTT TLS port |
| `MQTT_USERNAME` | *(empty)* | Broker username |
| `MQTT_PASSWORD` | *(empty)* | Broker password (store in `.env`, never commit) |
| `DEVICE_ID` | `busguard-01` | MQTT topic namespace `busguard/<device_id>/...` |

## Windows Adapter Notes

- **ST-LINK RTT (no extra adapter):** Install `pyocd`, connect `J3` (`J_SWD`), and run `.\start_rtt_bridge.ps1`. Without hardware attached, run `.\.venv\Scripts\python.exe test_fake_stm32_rtt.py` to test the exact TCP RTT path.
- **CANable 2.0 (`slcan`):** Set `CAN_INTERFACE=slcan` and `CAN_CHANNEL=COMx`.
- **CandleLight / gs_usb (`candle`):** Install `python-can-candle` and set `CAN_INTERFACE=candle`, `CAN_CHANNEL=0`.
- **PEAK PCAN-USB FD (`pcan`):** Install `python-can[pcan]`. `HardwareBridge` passes `f_clock_mhz=80` with explicit `nom_*`/`data_*` timing parameters (overridable via `CAN_CONFIG`).
- **Kvaser (`kvaser`):** Install Kvaser CANlib drivers and set `CAN_INTERFACE=kvaser`.

## Run Unit Tests

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```
