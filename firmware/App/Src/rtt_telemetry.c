#include "rtt_telemetry.h"
#include "SEGGER_RTT.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static char   s_rx_line[256];
static size_t s_rx_len = 0;

void RTT_Telemetry_Init(void) {
    SEGGER_RTT_Init();
    s_rx_len = 0;
}

void RTT_Telemetry_SendFrame(const INA229_Readings_t *meas,
                             const BusGuard_ProtState_t *prot,
                             uint32_t timestamp_ms,
                             uint8_t seq) {
    char buf[512];
    int n = snprintf(
        buf,
        sizeof(buf),
        "{\"timestamp_ms\":%lu,\"seq\":%u,"
        "\"v_bus_v\":%.2f,\"i_load_a\":%.2f,\"power_w\":%.2f,"
        "\"energy_wh\":%.3f,\"temp_c\":%.1f,"
        "\"gate_enabled\":%s,\"pwrgd\":%s,\"fault_state\":\"%s\","
        "\"event_code\":%u,\"alert_flags\":%u,\"alert_msg\":\"%s\","
        "\"thresholds\":{\"ov_limit_v\":%.2f,\"uv_limit_v\":%.2f,\"oc_limit_a\":%.2f,"
        "\"oc_warn_ratio\":%.2f,\"temp_warn_c\":%.1f,\"temp_trip_c\":%.1f}}\n",
        (unsigned long)timestamp_ms,
        (unsigned int)seq,
        (double)meas->v_bus_v,
        (double)meas->i_load_a,
        (double)meas->power_w,
        (double)meas->energy_wh,
        (double)meas->temp_c,
        prot->gate_enabled ? "true" : "false",
        prot->pwrgd ? "true" : "false",
        Protection_FaultString(prot->fault_state),
        (unsigned int)prot->event_code,
        (unsigned int)prot->alert_flags,
        Protection_AlertMessage(prot->event_code),
        (double)prot->thresholds.ov_limit_v,
        (double)prot->thresholds.uv_limit_v,
        (double)prot->thresholds.oc_limit_a,
        (double)prot->thresholds.oc_warn_ratio,
        (double)prot->thresholds.temp_warn_c,
        (double)prot->thresholds.temp_trip_c
    );
    if (n > 0 && n < (int)sizeof(buf)) {
        SEGGER_RTT_Write(0u, buf, (uint32_t)n);
    }
}

static float _parse_json_float(const char *line, const char *key, float fallback) {
    const char *p = strstr(line, key);
    if (!p) {
        return fallback;
    }
    const char *c = strchr(p, ':');
    return c ? strtof(c + 1, NULL) : fallback;
}

static void _handle_json_cmd(const char *line, BusGuard_ProtState_t *prot) {
    if (strstr(line, "\"SET_GATE\"") != NULL) {
        bool en = (strstr(line, "true") != NULL);
        Protection_SetGate(prot, en);
    } else if (strstr(line, "\"RESET_FAULT\"") != NULL) {
        Protection_ResetFault(prot);
    } else if (strstr(line, "\"UPDATE_THRESHOLDS\"") != NULL) {
        float ov       = _parse_json_float(line, "\"ov_limit_v\"", prot->thresholds.ov_limit_v);
        float uv       = _parse_json_float(line, "\"uv_limit_v\"", prot->thresholds.uv_limit_v);
        float oc       = _parse_json_float(line, "\"oc_limit_a\"", prot->thresholds.oc_limit_a);
        float oc_warn  = _parse_json_float(line, "\"oc_warn_ratio\"", prot->thresholds.oc_warn_ratio);
        float t_warn   = _parse_json_float(line, "\"temp_warn_c\"", prot->thresholds.temp_warn_c);
        float t_trip   = _parse_json_float(line, "\"temp_trip_c\"", prot->thresholds.temp_trip_c);
        Protection_UpdateThresholds(prot, ov, uv, oc, oc_warn, t_warn, t_trip);
    }
}

void RTT_Telemetry_PollCommands(BusGuard_ProtState_t *prot) {
    while (SEGGER_RTT_HasData(0u) > 0) {
        char ch = '\0';
        if (SEGGER_RTT_Read(0u, &ch, 1u) != 1u) {
            break;
        }
        if (ch == '\n' || ch == '\r') {
            if (s_rx_len > 0u) {
                s_rx_line[s_rx_len] = '\0';
                _handle_json_cmd(s_rx_line, prot);
                s_rx_len = 0u;
            }
        } else if (s_rx_len < sizeof(s_rx_line) - 1u) {
            s_rx_line[s_rx_len++] = ch;
        } else {
            s_rx_len = 0u;
        }
    }
}
