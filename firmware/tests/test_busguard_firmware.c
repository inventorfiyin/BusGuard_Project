#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

#include "app_main.h"
#include "board_pins.h"
#include "busguard_can.h"
#include "ina229.h"
#include "protection.h"
#include "rtt_telemetry.h"

static void test_ina229_math(void) {
    float lsb = INA229_ComputeCurrentLsb(INA229_MAX_CURRENT_A);
    assert(fabsf(lsb - (40.0f / 524288.0f)) < 1e-9f);

    /* SHUNT_CAL = 13107.2e6 * CURRENT_LSB * 0.002 = 2000 */
    uint16_t shunt_cal = INA229_ComputeShuntCal(lsb, R4_SHUNT_OHMS);
    assert(shunt_cal == 2000u);

    assert(INA229_VerifyIds(0x5449u, 0x2291u) == true);
    assert(INA229_VerifyIds(0x5449u, 0x2290u) == true);
    assert(INA229_VerifyIds(0x0000u, 0x2291u) == false);
    assert(INA229_VerifyIds(0x5449u, 0x1234u) == false);

    INA229_Readings_t meas;
    int32_t  raw_vbus = 122880;             /* 122880 * 195.3125 uV = 24.000 V */
    int32_t  raw_curr = 65536;              /* 65536 * (40 / 524288) = 5.000 A */
    uint32_t raw_pwr  = 491520u;            /* 491520 * 3.2 * lsb = 120.000 W */
    int16_t  raw_temp = 4608;               /* 4608 * 0.0078125 = 36.000 C */
    uint64_t raw_eng  = 11059200ULL;        /* 11059200 * 16 * 3.2 * lsb / 3600 = 12.000 Wh */
    INA229_DecodeRaw(raw_vbus, raw_curr, raw_pwr, raw_temp, raw_eng, lsb, &meas);

    assert(meas.valid == true);
    assert(fabsf(meas.v_bus_v - 24.0f) < 1e-4f);
    assert(fabsf(meas.i_load_a - 5.0f) < 1e-4f);
    assert(fabsf(meas.power_w - 120.0f) < 1e-3f);
    assert(fabsf(meas.temp_c - 36.0f) < 1e-4f);
    assert(fabsf(meas.energy_wh - 12.0f) < 1e-3f);
}

static void test_protection_state_machine(void) {
    BusGuard_ProtState_t prot;
    Protection_TestSetPwrgd(true);
    Protection_Init(&prot);

    /* Boot interlock: gate stays OFF at boot */
    assert(prot.gate_enabled == false);
    assert(prot.fault_state == FAULT_NORMAL);
    assert(fabsf(prot.thresholds.ov_limit_v - 36.0f) < 1e-4f);
    assert(fabsf(prot.thresholds.uv_limit_v - 9.0f) < 1e-4f);
    assert(fabsf(prot.thresholds.oc_limit_a - 10.0f) < 1e-4f);

    Protection_SetGate(&prot, true);
    assert(prot.gate_enabled == true);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "POWER_RESTORED") == 0);
    prot.event_pending = false;

    /* OC_WARN with 5% hysteresis (8.0 A on, 7.5 A off) */
    Protection_Evaluate(&prot, 24.0f, 8.1f, 35.0f, 120u);
    assert(prot.event_code == EVT_OVERCURRENT_WARN);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "OC_WARN") == 0);
    assert((prot.alert_flags & ALERT_FLAG_OC_WARN) != 0u);
    Protection_Evaluate(&prot, 24.0f, 7.7f, 35.0f, 130u);
    assert((prot.alert_flags & ALERT_FLAG_OC_WARN) != 0u);
    Protection_Evaluate(&prot, 24.0f, 7.4f, 35.0f, 140u);
    assert((prot.alert_flags & ALERT_FLAG_OC_WARN) == 0u);

    /* LOAD_OPEN: >= 0.50 A then < 0.10 A for > 1000 ms */
    Protection_Evaluate(&prot, 24.0f, 1.0f, 35.0f, 200u);
    Protection_Evaluate(&prot, 24.0f, 0.05f, 35.0f, 300u);
    assert((prot.alert_flags & ALERT_FLAG_APPLIANCE_CUTOFF) == 0u);
    Protection_Evaluate(&prot, 24.0f, 0.05f, 35.0f, 1350u);
    assert(prot.event_code == EVT_APPLIANCE_CUTOFF);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "LOAD_OPEN") == 0);

    /* HW_LATCH_TRIP: PB0 drops LOW after 100 ms grace for >= 30 ms */
    Protection_TestSetPwrgd(false);
    Protection_Evaluate(&prot, 24.0f, 1.0f, 35.0f, 1400u);
    assert(prot.fault_state == FAULT_NORMAL);
    Protection_Evaluate(&prot, 24.0f, 1.0f, 35.0f, 1435u);
    assert(prot.fault_state == FAULT_HW_FAULT);
    assert(prot.event_code == EVT_HW_LATCH_TRIP);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "HW_LATCH_TRIP") == 0);
    assert(prot.gate_enabled == false);

    /* Refuse gate enable while latched, then clear via ResetFault */
    Protection_SetGate(&prot, true);
    assert(prot.gate_enabled == false);
    Protection_TestSetPwrgd(true);
    Protection_ResetFault(&prot);
    assert(prot.fault_state == FAULT_NORMAL);
    assert(prot.gate_enabled == true);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "FAULT_RESET") == 0);

    /* OV_TRIP, UV_TRIP, OC_TRIP, THERMAL_TRIP */
    Protection_Evaluate(&prot, 36.5f, 1.0f, 35.0f, 1500u);
    assert(prot.fault_state == FAULT_OVERVOLTAGE);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "OV_TRIP") == 0);
    Protection_ResetFault(&prot);

    Protection_Evaluate(&prot, 8.5f, 1.0f, 35.0f, 1600u);
    assert(prot.fault_state == FAULT_UNDERVOLTAGE);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "UV_TRIP") == 0);
    Protection_ResetFault(&prot);

    Protection_Evaluate(&prot, 24.0f, 10.2f, 35.0f, 1700u);
    assert(prot.fault_state == FAULT_OVERCURRENT);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "OC_TRIP") == 0);
    Protection_ResetFault(&prot);

    Protection_Evaluate(&prot, 24.0f, 1.0f, 86.0f, 1800u);
    assert(prot.fault_state == FAULT_THERMAL);
    assert(strcmp(Protection_AlertMessage(prot.event_code), "THERMAL_TRIP") == 0);
    Protection_ResetFault(&prot);
}

static void test_can_pack_and_commands(void) {
    BusGuard_ProtState_t prot;
    Protection_Init(&prot);
    Protection_SetGate(&prot, true);
    prot.event_code  = EVT_OVERCURRENT_WARN;
    prot.alert_flags = ALERT_FLAG_OC_WARN | ALERT_FLAG_THERMAL_WARN;

    INA229_Readings_t meas = {
        .v_bus_v = 24.08f, .i_load_a = 8.20f, .power_w = 197.46f,
        .energy_wh = 1.234f, .temp_c = 61.5f, .valid = true,
    };

    /* CAN-FD 0x120 (16B) */
    uint8_t fd120[16];
    BusGuard_CAN_PackTelemetry(fd120, &meas, &prot);
    assert((((uint16_t)fd120[0] << 8) | fd120[1]) == 24080u);
    assert(fd120[13] == (uint8_t)EVT_OVERCURRENT_WARN);
    assert((((uint16_t)fd120[14] << 8) | fd120[15]) == 0x0084u);

    /* CAN-FD 0x122 (8B event) */
    uint8_t evt122[8];
    BusGuard_CAN_PackEvent(evt122, &meas, &prot, 0x33u);
    assert(evt122[0] == (uint8_t)EVT_OVERCURRENT_WARN);
    assert((((uint16_t)evt122[2] << 8) | evt122[3]) == 0x0084u);
    assert(evt122[6] == 0x33u);

    /* Classic CAN 0x120 + 0x123 (8B each) */
    uint8_t cl120[8], cl123[8];
    BusGuard_CAN_PackClassicTelemetry(cl120, cl123, &meas, &prot, 0x77u);
    assert((((uint16_t)cl120[0] << 8) | cl120[1]) == 24080u);
    assert((((uint16_t)cl120[2] << 8) | cl120[3]) == 820u); /* 8.20 A * 100 */
    assert(cl120[5] == (uint8_t)EVT_OVERCURRENT_WARN);
    assert((((uint16_t)cl123[4] << 8) | cl123[5]) == 0x0084u);
    assert(cl123[6] == 0x77u);

    /* Inbound 0x121 commands: SET_GATE, UPDATE_THRESHOLDS, RESET_FAULT */
    uint8_t cmd_gate_off[8] = {0x01u, 0x00u, 0, 0, 0, 0, 0, 0};
    BusGuard_CAN_HandleCommandFrame(cmd_gate_off, 8u, &prot);
    assert(prot.gate_enabled == false);

    uint8_t cmd_thresh[8] = {0x03u, 0x75u, 0x30u, 0x2Eu, 0xE0u, 0x2Eu, 0xE0u, 0}; /* 30.0 V, 12.0 V, 12.0 A */
    BusGuard_CAN_HandleCommandFrame(cmd_thresh, 8u, &prot);
    assert(fabsf(prot.thresholds.ov_limit_v - 30.0f) < 1e-3f);
    assert(fabsf(prot.thresholds.uv_limit_v - 12.0f) < 1e-3f);
    assert(fabsf(prot.thresholds.oc_limit_a - 12.0f) < 1e-3f);

    uint8_t cmd_reset[8] = {0x02u, 0, 0, 0, 0, 0, 0, 0};
    BusGuard_CAN_HandleCommandFrame(cmd_reset, 8u, &prot);
    assert(prot.gate_enabled == true);
    assert(prot.fault_state == FAULT_NORMAL);
}

int main(void) {
    test_ina229_math();
    test_protection_state_machine();
    test_can_pack_and_commands();
    BusGuard_AppInit(NULL, NULL);
    BusGuard_AppLoop();
    printf("ALL BUSGUARD FIRMWARE TESTS PASSED\n");
    return 0;
}
