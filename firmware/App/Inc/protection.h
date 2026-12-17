#ifndef PROTECTION_H
#define PROTECTION_H

#include <stdbool.h>
#include <stdint.h>

typedef enum {
    FAULT_NORMAL = 0,
    FAULT_OVERCURRENT = 1,
    FAULT_OVERVOLTAGE = 2,
    FAULT_UNDERVOLTAGE = 3,
    FAULT_HW_FAULT = 4,
    FAULT_THERMAL = 5
} BusGuard_Fault_t;

typedef enum {
    EVT_NORMAL            = 0,
    EVT_OVERVOLTAGE       = 1,
    EVT_UNDERVOLTAGE      = 2,
    EVT_OVERCURRENT_WARN  = 3,
    EVT_OVERCURRENT_TRIP  = 4,
    EVT_HW_LATCH_TRIP     = 5,
    EVT_APPLIANCE_CUTOFF  = 6,
    EVT_GATE_OFF_MANUAL   = 7,
    EVT_THERMAL_WARN      = 8,
    EVT_THERMAL_TRIP      = 9,
    EVT_FAULT_RESET       = 10,
    EVT_POWER_RESTORED    = 11
} BusGuard_EventCode_t;

/* Simultaneous alert bitmask (uint16_t) */
#define ALERT_FLAG_OV               (1u << 0)
#define ALERT_FLAG_UV               (1u << 1)
#define ALERT_FLAG_OC_WARN          (1u << 2)
#define ALERT_FLAG_OC_TRIP          (1u << 3)
#define ALERT_FLAG_HW_LATCH         (1u << 4)
#define ALERT_FLAG_APPLIANCE_CUTOFF (1u << 5)
#define ALERT_FLAG_GATE_OFF_MANUAL  (1u << 6)
#define ALERT_FLAG_THERMAL_WARN     (1u << 7)
#define ALERT_FLAG_THERMAL_TRIP     (1u << 8)

typedef struct {
    float ov_limit_v;
    float uv_limit_v;
    float oc_limit_a;
    float oc_warn_ratio;
    float temp_warn_c;
    float temp_trip_c;
} BusGuard_Thresholds_t;

typedef struct {
    bool                  gate_enabled;
    bool                  pwrgd;
    bool                  ina_alert;
    BusGuard_Fault_t      fault_state;
    BusGuard_EventCode_t  event_code;
    uint16_t              alert_flags;
    bool                  event_pending;
    BusGuard_Thresholds_t thresholds;
    uint32_t              gate_on_ms;
    uint32_t              pwrgd_low_since_ms;
    bool                  pwrgd_low_active;
    bool                  had_active_load;
    uint32_t              low_load_since_ms;
    bool                  low_load_active;
    bool                  oc_warn_active;
    bool                  temp_warn_active;
    bool                  prev_pwrgd;
} BusGuard_ProtState_t;

void Protection_Init(BusGuard_ProtState_t *st);
void Protection_SetGate(BusGuard_ProtState_t *st, bool enabled);
void Protection_ResetFault(BusGuard_ProtState_t *st);
void Protection_UpdateThresholds(BusGuard_ProtState_t *st,
                                 float ov_v,
                                 float uv_v,
                                 float oc_a,
                                 float oc_warn_ratio,
                                 float temp_warn_c,
                                 float temp_trip_c);
void Protection_Evaluate(BusGuard_ProtState_t *st,
                         float v_bus_v,
                         float i_load_a,
                         float temp_c,
                         uint32_t now_ms);
const char *Protection_FaultString(BusGuard_Fault_t fault);
const char *Protection_AlertMessage(BusGuard_EventCode_t evt);
bool Protection_EventIsAlarm(BusGuard_EventCode_t evt);

#ifndef USE_HAL_DRIVER
void Protection_TestSetPwrgd(bool high);
#endif

#endif /* PROTECTION_H */
