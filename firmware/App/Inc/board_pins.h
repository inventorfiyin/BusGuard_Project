#ifndef BOARD_PINS_H
#define BOARD_PINS_H

#include <stdint.h>

/*
 * BusGuard Rev A — STM32G431CBT6 (128 KB Flash / 32 KB RAM) Pinout & Hardware Constants
 * Clock: HSI 16 MHz -> PLL -> 170 MHz SYSCLK (PF0/PF1 HSE and PC14/PC15 LSE are NC).
 * Note: HSI +/-1% drift over temperature reduces 2 Mbps CAN-FD data-phase margin; Rev B plans an HSE crystal on PF0/PF1.
 */

/* SPI1: INA229AIDGST (U7), Mode 1 (CPOL=0, CPHA=1), Prescaler=32 (170 MHz / 32 = 5.3125 MHz < 10 MHz), PA5=SCK, PA6=MISO, PA7=MOSI */
#define INA229_CS_PORT                  GPIOA
#define INA229_CS_PIN                   GPIO_PIN_4   /* PA4 -> INA_CS (GPIO Output, init HIGH) */
#define INA229_ALERT_PORT               GPIOB
#define INA229_ALERT_PIN                GPIO_PIN_2   /* PB2 <- INA_ALERT (active-LOW open-drain; ext 10k pull-up + CubeMX GPIO_PULLUP) */

/* LM5069MM-1 (U2) latch-off (~13.75 A typ @ 55 mV across 4 mOhm R_SNS1, ~0.76 W; requires 2512 2W-3W shunt e.g. PA2512FKE7T0R004E, never 0603) */
#define PWRGD_PORT                      GPIOB
#define PWRGD_PIN                       GPIO_PIN_0   /* PB0 <- HS_PGD (open-drain active-high; R6 is on PG10/NRST, enable CubeMX GPIO_PULLUP) */
#define HOTSWAP_EN_PORT                 GPIOB
#define HOTSWAP_EN_PIN                  GPIO_PIN_1   /* PB1 -> Q3 N-MOSFET -> HS_EN (active-LOW enable, init HIGH = gate OFF; R7 10k to GND_BUS, no +3V3) */

/* Gate stays OFF at boot until INA229 ID check passes; set to 1 to auto-enable after INA229_Init() succeeds */
#ifndef BUSGUARD_AUTO_ENABLE_ON_BOOT
#define BUSGUARD_AUTO_ENABLE_ON_BOOT    0
#endif

/* FDCAN1: ISO1044BD (U9), PA11=CAN_RX, PA12=CAN_TX, 500 kbps nominal / 2 Mbps data, R11=120 Ohm via J4 */
/* Set to 1 for Classic CAN 2.0B (8-byte DLC, 500 kbps) for ESP32/ESP32-C3/ESP32-S3 TWAI gateways */
#ifndef BUSGUARD_CAN_CLASSIC_MODE
#define BUSGUARD_CAN_CLASSIC_MODE       0
#endif

/* PC13 and unused GPIOs are NC on Rev A; define BUSGUARD_HAS_STATUS_LED only if a bench LED is attached */
#ifdef BUSGUARD_HAS_STATUS_LED
#define LED_STATUS_PORT                 GPIOC
#define LED_STATUS_PIN                  GPIO_PIN_13
#endif

/* Telemetry shunt: R4 = 2 mOhm Kelvin-connected (INA229AIDGST U7, 85 V max, -40 to +125 C) */
#define R4_SHUNT_OHMS                   0.002f
/* Hot-swap shunt: R_SNS1 = 4 mOhm (LM5069MM-1 U2, ~13.75 A typ @ 55 mV, ~0.76 W; 2512 2W-3W metal-element e.g. Yageo PA2512FKE7T0R004E 3W +/-1% +/-50ppm/C LCSC C375693, never 0603) */
#define R_SNS1_OHMS                     0.004f
#define BUSGUARD_SHUNT_OHMS             R4_SHUNT_OHMS
#define INA229_MAX_CURRENT_A            40.0f

/* Default software protection thresholds (9-36 V J1 input; INA229 range -40 to +125 C) */
#define BUSGUARD_DEFAULT_OV_V           36.0f
#define BUSGUARD_DEFAULT_UV_V           9.0f
#define BUSGUARD_DEFAULT_OC_A           10.0f
#define BUSGUARD_DEFAULT_OC_WARN_RATIO  0.80f
#define BUSGUARD_DEFAULT_TEMP_WARN_C    60.0f
#define BUSGUARD_DEFAULT_TEMP_TRIP_C    85.0f

#endif /* BOARD_PINS_H */
