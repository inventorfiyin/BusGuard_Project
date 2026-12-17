<#
.SYNOPSIS
    Starts the pyOCD SEGGER RTT TCP server for BusGuard STM32G431CBT6 over ST-LINK (J_SWD).
    Once running, switch the BusGuard Web Dashboard to HARDWARE (STLINK_RTT) mode.
#>
param(
    [string]$Target = "stm32g431cb",
    [int]$Port = 19021
)

$ErrorActionPreference = "Stop"
Write-Host "Starting pyOCD RTT TCP server for $Target on 127.0.0.1:$Port ..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray

pyocd rtt -t $Target --rtt-server-port $Port
