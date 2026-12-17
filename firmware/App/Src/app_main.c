#include "app_main.h"
#include "board_pins.h"
#include "busguard_can.h"
#include "ina229.h"
#include "protection.h"
#include "rtt_telemetry.h"

#ifdef USE_HAL_DRIVER
#include "stm32g4xx_hal.h"
#ifdef BUSGUARD_ENABLE_IWDG
extern IWDG_HandleTypeDef hiwdg;
#endif
#endif

#define SENSE_PERIOD_MS         10u   /* 100 Hz INA229 sampling & protection */
#define TELEMETRY_PERIOD_MS     40u   /*  25 Hz CAN + RTT broadcast */

static void                 *s_hspi1 = NULL;
static void                 *s_hfdcan1 = NULL;
static BusGuard_ProtState_t  s_prot;
static INA229_Readings_t     s_meas;
static bool                  s_ina_ok = false;
static uint32_t              s_last_sense_ms = 0u;
static uint32_t              s_last_telem_ms = 0u;
static uint8_t               s_seq = 0u;
#ifdef BUSGUARD_HAS_STATUS_LED
static uint32_t              s_last_led_ms = 0u;
#endif

static uint32_t _get_tick_ms(void) {
#ifdef USE_HAL_DRIVER
    return HAL_GetTick();
#else
    return 0u;
#endif
}

static void _publish_telemetry(uint32_t now_ms, bool send_event_burst) {
    uint8_t seq = s_seq++;
    BusGuard_CAN_SendTelemetry(s_hfdcan1, &s_meas, &s_prot, seq);
    if (send_event_burst) {
        BusGuard_CAN_SendEvent(s_hfdcan1, &s_meas, &s_prot, seq);
    }
    RTT_Telemetry_SendFrame(&s_meas, &s_prot, now_ms, seq);
}

void BusGuard_AppInit(void *hspi1, void *hfdcan1) {
    s_hspi1   = hspi1;
    s_hfdcan1 = hfdcan1;

    RTT_Telemetry_Init();
    Protection_Init(&s_prot); /* PB1 HIGH -> load gate OFF until INA229 ID check passes */
    s_ina_ok = INA229_Init(s_hspi1, R4_SHUNT_OHMS, INA229_MAX_CURRENT_A);
    BusGuard_CAN_Init(s_hfdcan1);

#if BUSGUARD_AUTO_ENABLE_ON_BOOT
    if (s_ina_ok) {
        Protection_SetGate(&s_prot, true);
    }
#endif

    s_last_sense_ms = _get_tick_ms();
    s_last_telem_ms = s_last_sense_ms;
    s_seq           = 0u;
#ifdef BUSGUARD_HAS_STATUS_LED
    s_last_led_ms   = s_last_sense_ms;
#endif
}

void BusGuard_AppLoop(void) {
    uint32_t now_ms = _get_tick_ms();

#ifdef BUSGUARD_ENABLE_IWDG
#ifdef USE_HAL_DRIVER
    HAL_IWDG_Refresh(&hiwdg);
#endif
#endif

    BusGuard_CAN_PollCommands(s_hfdcan1, &s_prot);
    RTT_Telemetry_PollCommands(&s_prot);

    /* Keep gate locked OFF if INA229 failed startup ID verification */
    if (!s_ina_ok && s_prot.gate_enabled) {
        Protection_SetGate(&s_prot, false);
    }

    if ((now_ms - s_last_sense_ms) >= SENSE_PERIOD_MS) {
        s_last_sense_ms = now_ms;

        if (s_ina_ok && INA229_ReadTelemetry(s_hspi1, &s_meas) && s_meas.valid) {
            Protection_Evaluate(&s_prot, s_meas.v_bus_v, s_meas.i_load_a, s_meas.temp_c, now_ms);
        }
    }

    if (s_prot.event_pending) {
        s_prot.event_pending = false;
        s_last_telem_ms      = now_ms;
        _publish_telemetry(now_ms, Protection_EventIsAlarm(s_prot.event_code));
    }

    if ((now_ms - s_last_telem_ms) >= TELEMETRY_PERIOD_MS) {
        s_last_telem_ms = now_ms;
        _publish_telemetry(now_ms, false);
    }

#ifdef BUSGUARD_HAS_STATUS_LED
    uint32_t led_period = (s_prot.fault_state == FAULT_NORMAL) ? 500u : 100u;
    if ((now_ms - s_last_led_ms) >= led_period) {
        s_last_led_ms = now_ms;
#ifdef USE_HAL_DRIVER
        HAL_GPIO_TogglePin(LED_STATUS_PORT, LED_STATUS_PIN);
#endif
    }
#endif
}

void BusGuard_OnInaAlertExti(uint16_t gpio_pin) {
#ifdef USE_HAL_DRIVER
    if (gpio_pin == INA229_ALERT_PIN) {
        s_prot.ina_alert = true;
    }
#else
    (void)gpio_pin;
#endif
}
