# BusGuard Rev A Firmware (`STM32G431CBT6`)

Status: Rev A firmware verified via host C11 unit tests (`-Wall -Wextra -Werror`); target hardware bring-up pending PCB fabrication.

## Target & Pinout
- **MCU:** `STM32G431CBT6` (LQFP48, 128 KB Flash, 32 KB SRAM, `HSI 16 MHz -> PLL -> 170 MHz SYSCLK`).
- **Telemetry (`SPI1`, `INA229AIDGST` `U7`, `R4 = 2 mOhm` Kelvin shunt):** Mode 1 (`CPOL=0, CPHA=1`), Prescaler `32` (`5.3125 MHz < 10 MHz`), Software NSS.

| Signal | STM32 Pin | Direction / Mode | Notes |
| --- | --- | --- | --- |
| `INA_CS` | `PA4` | GPIO Output PP (init `HIGH`) | `SPI1` chip select |
| `SPI_SCK` | `PA5` | `SPI1_SCK` | Mode 1, `5.3125 MHz` |
| `SPI_MISO` | `PA6` | `SPI1_MISO` | — |
| `SPI_MOSI` | `PA7` | `SPI1_MOSI` | — |
| `INA_ALERT` | `PB2` | Input / EXTI Falling (`GPIO_PULLUP`) | Active-LOW open-drain + ext `10 kOhm` pull-up |
| `HS_PGD` | `PB0` | Input (`GPIO_PULLUP`) | `LM5069MM-1` open-drain PGD (`R6` is on `NRST`) |
| `HS_EN` | `PB1` | GPIO Output PP (init `HIGH`) | Active-LOW enable via `Q3`; `R7 10 kOhm` to `GND_BUS` |
| `CAN_RX` | `PA11` | `FDCAN1_RX` | `ISO1044BD`, `500 kbps` / `2 Mbps` |
| `CAN_TX` | `PA12` | `FDCAN1_TX` | `R11 = 120 Ohm` via `J4` jumper |
| `SWDIO` / `SWCLK` | `PA13` / `PA14` | `SWD` | Bidirectional `SEGGER RTT Channel 0` |

- **Classic CAN Option:** Set `#define BUSGUARD_CAN_CLASSIC_MODE 1` in `App/Inc/board_pins.h` (and configure `FDCAN1` for Classic CAN `500 kbps`, BRS OFF) to split telemetry into 8-byte `0x120` + `0x123` frames for external ESP32/TWAI bridges.
- **SEGGER RTT:** Real ring-buffer `SEGGER_RTT.c`, `SEGGER_RTT.h`, and `SEGGER_RTT_Conf.h` are vendored in `Middlewares/SEGGER_RTT/` and compiled into `BusGuard_App`.
- **Optional Macros:** `BUSGUARD_AUTO_ENABLE_ON_BOOT` (`0` default; gate stays OFF until `INA229` passes `0x5449`/`0x2291` ID check), `BUSGUARD_HAS_STATUS_LED` (`PC13` NC on Rev A), `BUSGUARD_ENABLE_IWDG` (calls `HAL_IWDG_Refresh(&hiwdg)` in `BusGuard_AppLoop()`).

## Host Unit Tests
Run from the `BusGuard_Project` root (PowerShell):
```powershell
gcc -std=c11 -Wall -Wextra -Werror `
  -Ifirmware/App/Inc -Ifirmware/Middlewares/SEGGER_RTT `
  firmware/tests/test_busguard_firmware.c `
  firmware/App/Src/app_main.c firmware/App/Src/ina229.c `
  firmware/App/Src/protection.c firmware/App/Src/busguard_can.c `
  firmware/App/Src/rtt_telemetry.c firmware/Middlewares/SEGGER_RTT/SEGGER_RTT.c `
  -o build_test.exe -lm
.\build_test.exe
```

## STM32CubeMX & CMake Integration
1. Link `BusGuard_App` in your CubeMX `CMakeLists.txt`:
   ```cmake
   add_subdirectory(firmware)
   target_link_libraries(${CMAKE_PROJECT_NAME} BusGuard_App)
   ```
2. Add only these `USER CODE` blocks in `Core/Src/main.c`:
   ```c
   /* USER CODE BEGIN Includes */
   #include "app_main.h"
   /* USER CODE END Includes */

   /* USER CODE BEGIN 2 */
   BusGuard_AppInit(&hspi1, &hfdcan1);
   /* USER CODE END 2 */

   /* USER CODE BEGIN WHILE */
   while (1)
   {
     BusGuard_AppLoop();
     /* USER CODE END WHILE */

   /* USER CODE BEGIN 4 */
   void HAL_GPIO_EXTI_Callback(uint16_t GPIO_Pin)
   {
     BusGuard_OnInaAlertExti(GPIO_Pin);
   }
   /* USER CODE END 4 */
   ```

## Rev A Errata / Rev B Notes
1. **`R_SNS1` (`4 mOhm`) `0603 -> 2512` Swap:** At `~13.75 A` typ (`55 mV`), `R_SNS1` dissipates `~0.76 W`. Use a `2512` `2 W-3 W` metal-element shunt (e.g., Yageo `PA2512FKE7T0R004E`, `3 W`, `+-1%`, `+-50 ppm/C`, LCSC `C375693`) instead of `0603`, and verify `VBUS_PROT` enters `VIN` (pin 2) first and `Q2` drain attaches to `SENSE` (pin 1).
2. **HSE Crystal for Rev B:** Internal `16 MHz` HSI (`+/-1%` drift over temperature) narrows `2 Mbps` CAN-FD data-phase timing margin; add an external HSE crystal on `PF0`/`PF1` in Rev B.
3. **KiCad Net Labels:** Ensure `U6` `CAN_TX`/`CAN_RX` match `U9` `CAN_TXD`/`CAN_RXD` and `U6` `HS_PG` matches `U2` `HS_PGD`.
