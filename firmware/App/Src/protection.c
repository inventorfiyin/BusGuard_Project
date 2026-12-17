#include "protection.h"
#include "board_pins.h"
#include "ina229.h"

#ifdef USE_HAL_DRIVER
#include "stm32g4xx_hal.h"
#endif

#define PWRGD_STARTUP_GRACE_MS   100u
#define PWRGD_DEBOUNCE_MS         30u
#define APPLIANCE_ACTIVE_A       0.50f
#define APPLIANCE_CUTOFF_A       0.10f
#define APPLIANCE_CUTOFF_MS     1000u
#define OC_WARN_HYST_RATIO       0.05f
#define TEMP_WARN_HYST_C         3.0f

static uint32_t _get_tick(void) {
#ifdef USE_HAL_DRIVER
    return HAL_GetTick();
#else
    return 0u;
#endif
}

static void _write_hotswap_en(bool enable) {
#ifdef USE_HAL_DRIVER
    /*
     * PB1 drives inverting N-MOSFET Q3:
     *   GPIO_PIN_RESET (LOW)  -> Q3 OFF -> LM5069 UVLO/EN rises (gate ENABLED)
     *   GPIO_PIN_SET   (HIGH) -> Q3 ON  -> HS_EN pulled to GND_BUS (gate DISABLED / latch reset)
     */
    GPIO_PinState state = enable ? GPIO_PIN_RESET : GPIO_PIN_SET;
    HAL_GPIO_WritePin(HOTSWAP_EN_PORT, HOTSWAP_EN_PIN, state);
#else
    (void)enable;
#endif
}

#ifndef USE_HAL_DRIVER
static bool s_mock_pwrgd = true;
void Protection_TestSetPwrgd(bool high) {
    s_mock_pwrgd = high;
}
#endif

static bool _read_pwrgd(void) {
#ifdef USE_HAL_DRIVER
    return (HAL_GPIO_ReadPin(PWRGD_PORT, PWRGD_PIN) == GPIO_PIN_SET);
#else
    return s_mock_pwrgd;
#endif
}

static void _raise_event(BusGuard_ProtState_t *st, BusGuard_EventCode_t evt) {
    st->event_code    = evt;
    st->event_pending = true;
}

static void _trip_gate(BusGuard_ProtState_t *st,
                       BusGuard_Fault_t fault,
                       BusGuard_EventCode_t evt,
                       uint16_t flag_bit) {
    st->fault_state   = fault;
    st->gate_enabled  = false;
    st->pwrgd         = false;
    st->alert_flags  |= flag_bit;
    _write_hotswap_en(false);
    _raise_event(st, evt);
}

void Protection_Init(BusGuard_ProtState_t *st) {
    /* Always keep PB1 HIGH (gate OFF) at init; caller enables after INA229 ID verification */
    st->gate_enabled             = false;
    st->ina_alert                = false;
    st->fault_state              = FAULT_NORMAL;
    st->event_code               = EVT_NORMAL;
    st->alert_flags              = 0u;
    st->event_pending            = false;
    st->thresholds.ov_limit_v    = BUSGUARD_DEFAULT_OV_V;
    st->thresholds.uv_limit_v    = BUSGUARD_DEFAULT_UV_V;
    st->thresholds.oc_limit_a    = BUSGUARD_DEFAULT_OC_A;
    st->thresholds.oc_warn_ratio = BUSGUARD_DEFAULT_OC_WARN_RATIO;
    st->thresholds.temp_warn_c   = BUSGUARD_DEFAULT_TEMP_WARN_C;
    st->thresholds.temp_trip_c   = BUSGUARD_DEFAULT_TEMP_TRIP_C;
    st->gate_on_ms               = _get_tick();
    st->pwrgd_low_since_ms       = 0u;
    st->pwrgd_low_active         = false;
    st->had_active_load          = false;
    st->low_load_since_ms        = 0u;
    st->low_load_active          = false;
    st->oc_warn_active           = false;
    st->temp_warn_active         = false;
    _write_hotswap_en(false);
    st->pwrgd      = false;
    st->prev_pwrgd = false;
}

void Protection_SetGate(BusGuard_ProtState_t *st, bool enabled) {
    if (enabled && st->fault_state != FAULT_NORMAL) {
        return; /* Refuse to re-enable while fault is latched */
    }
    bool changed = (st->gate_enabled != enabled);
    st->gate_enabled = enabled;
    _write_hotswap_en(enabled);

    if (enabled) {
        st->gate_on_ms        = _get_tick();
        st->pwrgd_low_active  = false;
        st->had_active_load   = false;
        st->low_load_active   = false;
        st->alert_flags      &= (uint16_t)~(ALERT_FLAG_GATE_OFF_MANUAL | ALERT_FLAG_APPLIANCE_CUTOFF);
        st->pwrgd             = _read_pwrgd();
        if (changed) {
            _raise_event(st, EVT_POWER_RESTORED);
        }
    } else {
        st->pwrgd           = false;
        st->had_active_load = false;
        st->low_load_active = false;
        st->alert_flags    |= ALERT_FLAG_GATE_OFF_MANUAL;
        if (changed) {
            _raise_event(st, EVT_GATE_OFF_MANUAL);
        }
    }
    st->prev_pwrgd = st->pwrgd;
}

void Protection_ResetFault(BusGuard_ProtState_t *st) {
    /* Drive PB1 HIGH (Q3 ON -> pull UVLO low) to clear LM5069MM-1 hardware latch */
    _write_hotswap_en(false);
#ifdef USE_HAL_DRIVER
    HAL_Delay(2);
#endif
    st->fault_state       = FAULT_NORMAL;
    st->ina_alert         = false;
    st->alert_flags       = 0u;
    st->oc_warn_active    = false;
    st->temp_warn_active  = false;
    st->pwrgd_low_active  = false;
    st->had_active_load   = false;
    st->low_load_active   = false;
    st->gate_enabled      = true;
    st->gate_on_ms        = _get_tick();
    _write_hotswap_en(true);
    st->pwrgd             = _read_pwrgd();
    st->prev_pwrgd        = st->pwrgd;
    _raise_event(st, EVT_FAULT_RESET);
}

void Protection_UpdateThresholds(BusGuard_ProtState_t *st,
                                 float ov_v,
                                 float uv_v,
                                 float oc_a,
                                 float oc_warn_ratio,
                                 float temp_warn_c,
                                 float temp_trip_c) {
    st->thresholds.ov_limit_v = ov_v;
    st->thresholds.uv_limit_v = uv_v;
    st->thresholds.oc_limit_a = oc_a;
    if (oc_warn_ratio > 0.1f && oc_warn_ratio < 1.0f) {
        st->thresholds.oc_warn_ratio = oc_warn_ratio;
    }
    if (temp_warn_c > 0.0f) {
        st->thresholds.temp_warn_c = temp_warn_c;
    }
    if (temp_trip_c > st->thresholds.temp_warn_c) {
        st->thresholds.temp_trip_c = temp_trip_c;
    }
}

void Protection_Evaluate(BusGuard_ProtState_t *st,
                         float v_bus_v,
                         float i_load_a,
                         float temp_c,
                         uint32_t now_ms) {
    st->pwrgd     = st->gate_enabled && _read_pwrgd();
    st->ina_alert = INA229_AlertTriggered();

    /* Thermal warning with hysteresis (monitored even when gate is OFF) */
    float temp_clear_c = st->thresholds.temp_warn_c - TEMP_WARN_HYST_C;
    if (!st->temp_warn_active && temp_c >= st->thresholds.temp_warn_c) {
        st->temp_warn_active = true;
        st->alert_flags     |= ALERT_FLAG_THERMAL_WARN;
        if (st->fault_state == FAULT_NORMAL) {
            _raise_event(st, EVT_THERMAL_WARN);
        }
    } else if (st->temp_warn_active && temp_c < temp_clear_c) {
        st->temp_warn_active = false;
        st->alert_flags     &= (uint16_t)~ALERT_FLAG_THERMAL_WARN;
    }

    if (!st->gate_enabled || st->fault_state != FAULT_NORMAL) {
        st->prev_pwrgd = st->pwrgd;
        return;
    }

    /* Detect rising PWRGD after gate enable */
    if (!st->prev_pwrgd && st->pwrgd) {
        _raise_event(st, EVT_POWER_RESTORED);
    }
    st->prev_pwrgd = st->pwrgd;

    /* Hard protection trips (highest priority) */
    if (v_bus_v > st->thresholds.ov_limit_v) {
        _trip_gate(st, FAULT_OVERVOLTAGE, EVT_OVERVOLTAGE, ALERT_FLAG_OV);
        return;
    }
    if (v_bus_v < st->thresholds.uv_limit_v) {
        _trip_gate(st, FAULT_UNDERVOLTAGE, EVT_UNDERVOLTAGE, ALERT_FLAG_UV);
        return;
    }
    if (i_load_a >= st->thresholds.oc_limit_a) {
        _trip_gate(st, FAULT_OVERCURRENT, EVT_OVERCURRENT_TRIP, ALERT_FLAG_OC_TRIP);
        return;
    }
    if (temp_c >= st->thresholds.temp_trip_c) {
        _trip_gate(st, FAULT_THERMAL, EVT_THERMAL_TRIP, ALERT_FLAG_THERMAL_TRIP);
        return;
    }

    /* LM5069MM-1 hardware latch trip: PGD drops LOW for >= 30 ms after 100 ms startup grace */
    if ((now_ms - st->gate_on_ms) >= PWRGD_STARTUP_GRACE_MS) {
        if (!st->pwrgd) {
            if (!st->pwrgd_low_active) {
                st->pwrgd_low_active   = true;
                st->pwrgd_low_since_ms = now_ms;
            } else if ((now_ms - st->pwrgd_low_since_ms) >= PWRGD_DEBOUNCE_MS) {
                _trip_gate(st, FAULT_HW_FAULT, EVT_HW_LATCH_TRIP, ALERT_FLAG_HW_LATCH);
                return;
            }
        } else {
            st->pwrgd_low_active = false;
        }
    }

    /* Overcurrent warning with hysteresis */
    float oc_warn_on  = st->thresholds.oc_warn_ratio * st->thresholds.oc_limit_a;
    float oc_warn_off = (st->thresholds.oc_warn_ratio - OC_WARN_HYST_RATIO) * st->thresholds.oc_limit_a;
    if (!st->oc_warn_active && i_load_a >= oc_warn_on) {
        st->oc_warn_active = true;
        st->alert_flags   |= ALERT_FLAG_OC_WARN;
        _raise_event(st, EVT_OVERCURRENT_WARN);
    } else if (st->oc_warn_active && i_load_a < oc_warn_off) {
        st->oc_warn_active = false;
        st->alert_flags   &= (uint16_t)~ALERT_FLAG_OC_WARN;
    }

    /* Appliance cutoff detection: active load (>= 0.50 A) drops below 0.10 A for > 1000 ms */
    if (i_load_a >= APPLIANCE_ACTIVE_A) {
        st->had_active_load = true;
        st->low_load_active = false;
        st->alert_flags    &= (uint16_t)~ALERT_FLAG_APPLIANCE_CUTOFF;
    } else if (st->had_active_load && i_load_a < APPLIANCE_CUTOFF_A) {
        if (!st->low_load_active) {
            st->low_load_active   = true;
            st->low_load_since_ms = now_ms;
        } else if ((now_ms - st->low_load_since_ms) > APPLIANCE_CUTOFF_MS &&
                   (st->alert_flags & ALERT_FLAG_APPLIANCE_CUTOFF) == 0u) {
            st->alert_flags |= ALERT_FLAG_APPLIANCE_CUTOFF;
            _raise_event(st, EVT_APPLIANCE_CUTOFF);
        }
    } else {
        st->low_load_active = false;
    }
}

const char *Protection_FaultString(BusGuard_Fault_t fault) {
    switch (fault) {
        case FAULT_OVERCURRENT:  return "TRIPPED: OVERCURRENT";
        case FAULT_OVERVOLTAGE:  return "TRIPPED: OVERVOLTAGE";
        case FAULT_UNDERVOLTAGE: return "TRIPPED: UNDERVOLTAGE";
        case FAULT_HW_FAULT:     return "TRIPPED: HW_FAULT";
        case FAULT_THERMAL:      return "TRIPPED: THERMAL";
        case FAULT_NORMAL:
        default:                 return "NORMAL";
    }
}

const char *Protection_AlertMessage(BusGuard_EventCode_t evt) {
    switch (evt) {
        case EVT_OVERVOLTAGE:      return "OV_TRIP";
        case EVT_UNDERVOLTAGE:     return "UV_TRIP";
        case EVT_OVERCURRENT_WARN: return "OC_WARN";
        case EVT_OVERCURRENT_TRIP: return "OC_TRIP";
        case EVT_HW_LATCH_TRIP:    return "HW_LATCH_TRIP";
        case EVT_APPLIANCE_CUTOFF: return "LOAD_OPEN";
        case EVT_GATE_OFF_MANUAL:  return "GATE_OFF_MANUAL";
        case EVT_THERMAL_WARN:     return "THERMAL_WARN";
        case EVT_THERMAL_TRIP:     return "THERMAL_TRIP";
        case EVT_FAULT_RESET:      return "FAULT_RESET";
        case EVT_POWER_RESTORED:   return "POWER_RESTORED";
        case EVT_NORMAL:
        default:                   return "NOMINAL";
    }
}

bool Protection_EventIsAlarm(BusGuard_EventCode_t evt) {
    switch (evt) {
        case EVT_OVERVOLTAGE:
        case EVT_UNDERVOLTAGE:
        case EVT_OVERCURRENT_WARN:
        case EVT_OVERCURRENT_TRIP:
        case EVT_HW_LATCH_TRIP:
        case EVT_APPLIANCE_CUTOFF:
        case EVT_THERMAL_WARN:
        case EVT_THERMAL_TRIP:
            return true;
        default:
            return false;
    }
}
