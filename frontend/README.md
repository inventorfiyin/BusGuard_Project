# BusGuard Frontend

React + Vite + Tailwind CSS instrument UI for BusGuard.

- **Status:** Rev A UI verified in browser simulation pending hardware bring-up.

## Run Locally

```powershell
cd frontend
npm install
npm run dev
```

## Deploy to Vercel

1. Set **Root Directory** to `frontend` and **Framework Preset** to `Vite`.
2. Build command: `npm run build` | Output directory: `dist`.
3. `DEMO` mode runs entirely in the browser with no backend required.
4. For `CLOUD_MQTT`, optionally set `VITE_MQTT_WSS_URL`, `VITE_MQTT_USERNAME`, and `VITE_DEVICE_ID`; enter passwords only at runtime in the **MQTT** settings modal.
