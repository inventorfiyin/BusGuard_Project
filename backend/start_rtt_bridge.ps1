$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PyOcd = Join-Path $ScriptDir ".venv\Scripts\pyocd.exe"
$RttPort = if ($env:RTT_PORT) { $env:RTT_PORT } else { "19021" }

if (-not (Test-Path $PyOcd)) {
    Write-Error "pyocd not found in backend\.venv. Install with: .\.venv\Scripts\pip.exe install pyocd"
    exit 1
}

Write-Host "Starting pyOCD ST-LINK RTT TCP server on 127.0.0.1:$RttPort (target: stm32g431cb)..."
& $PyOcd rtt -t stm32g431cb --port $RttPort
