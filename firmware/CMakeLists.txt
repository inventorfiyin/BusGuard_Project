cmake_minimum_required(VERSION 3.22)
project(BusGuard_Firmware C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)

# BusGuard Application + SEGGER RTT sources
# Link into your STM32CubeMX target by adding BusGuard_App to target_link_libraries()
add_library(BusGuard_App STATIC
    App/Src/app_main.c
    App/Src/ina229.c
    App/Src/protection.c
    App/Src/busguard_can.c
    App/Src/rtt_telemetry.c
    Middlewares/SEGGER_RTT/SEGGER_RTT.c
)

target_include_directories(BusGuard_App PUBLIC
    App/Inc
    Middlewares/SEGGER_RTT
)
