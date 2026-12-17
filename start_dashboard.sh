#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Starting BusGuard Telemetry Backend on http://localhost:8001 ..."
cd "$ROOT_DIR/backend"
if [ -x ".venv/bin/python" ]; then
  .venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port 8001 &
else
  python3 -m uvicorn main:app --host 0.0.0.0 --port 8001 &
fi
BACKEND_PID=$!

cleanup() {
  echo "Stopping BusGuard Backend (PID $BACKEND_PID)..."
  kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT

echo "Starting BusGuard React Frontend on http://localhost:5173 ..."
cd "$ROOT_DIR/frontend"
npm run dev
