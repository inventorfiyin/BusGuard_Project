# BusGuard

DC feeder protection, hot-swap switching, and telemetry instrument for `12 V`–`48 V` buses.

- **Hardware:** `STM32G431CBT6`, `TI INA229` (20-bit SPI power monitor), `TI LM5069MM-1` (latch-off hot-swap controller), `TI LM74700` (ideal diode), `TI ISO1044BD` (isolated CAN-FD).
- **Status:** Rev A PCB designed; web dashboard & browser simulation (`DEMO`) verified; physical hardware bring-up pending PCB fabrication/assembly.

## Hardware Bring-Up (Pending Physical PCB)

The following steps cannot be executed until the physical Rev A PCB is fabricated and on the bench:
1. Verify KiCad schematic items before fab (`U2` `R_SNS1`/`VIN`/`SENSE` wiring, `HS_PG` net naming, `R7`/`R9` on `PB1`, optional crystal on `PF0`/`PF1` for `2 Mbps` CAN-FD).
2. Generate the STM32CubeMX project for `STM32G431CBTx` and call `BusGuard_AppInit(&hspi1, &hfdcan1)` and `BusGuard_AppLoop()` from `main.c`.
3. Install `pyocd` in `backend/.venv` and validate live `STLINK_RTT` (`J3` `J_SWD`) and `FDCAN1` (`J5`) telemetry.

## Architecture

```text
+-------------------+       WSS / MQTT (TLS)       +------------------------+
|  Browser UI       | <--------------------------> |  Cloud MQTT Broker     |
|  (Vercel Static)  |                              |  (HiveMQ / EMQX / etc) |
|                   |                              +-----------+------------+
|  Modes:           |                                          ^
|  - DEMO (local)   |                                          | TLS 8883
|  - CLOUD_MQTT     |       ws://localhost:8001                v
|  - LOCAL_RTT/CAN  | <--------------------------> +-----------+------------+
+-------------------+                              |  Python FastAPI Bridge |
                                                   |  (ST-LINK RTT / CAN)   |
                                                   +-----------+------------+
                                                               ^
                                                               | SWD / FDCAN1
                                                   +-----------+------------+
                                                   |  STM32G431CBT6 PCB     |
                                                   +------------------------+
```

- **`DEMO`:** Client-side physics simulator running in the browser (`12 V` / `24 V` / `48 V`, ripple, `Wh`, thermal rise, `LM5069` latch-off). Requires no backend.
- **`CLOUD_MQTT`:** Connects over `wss://` to an MQTT broker (`busguard/<device_id>/telemetry`, `/alerts`, `/status`, `/cmd`).
- **`LOCAL_RTT` / `LOCAL_CAN`:** Connects to the local FastAPI service for direct bench testing over ST-LINK SWD RTT or USB-to-CAN-FD.

## Local Development

### Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8001
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```

## Vercel Deployment

1. Import the repository in Vercel with **Root Directory** set to `frontend` and **Framework Preset** set to `Vite`.
2. Build command: `npm run build` | Output directory: `dist`.
3. Optional build-time environment variables (none required for `DEMO` mode):
   - `VITE_MQTT_WSS_URL`
   - `VITE_MQTT_USERNAME`
   - `VITE_DEVICE_ID`
4. Enter broker passwords only at runtime in the UI **MQTT** settings panel (never bake secrets into `VITE_*` variables).
