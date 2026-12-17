#include "busguard_can.h"
#include "board_pins.h"
#include <string.h>

#ifdef USE_HAL_DRIVER
#include "stm32g4xx_hal.h"
#endif

static uint8_t _encode_status(const BusGuard_ProtState_t *prot) {
    return (uint8_t)((prot->gate_enabled ? 0x01u : 0x00u) |
                     (prot->pwrgd ? 0x02u : 0x00u) |
                     (((uint8_t)prot->fault_state & 0x0Fu) << 4));
}

static uint16_t _clamp_v_mv(float v_bus_v) {
    float v = (v_bus_v < 0.0f) ? 0.0f : ((v_bus_v > 65.535f) ? 65.535f : v_bus_v);
    return (uint16_t)(v * 1000.0f);
}

bool BusGuard_CAN_Init(void *hfdcan) {
#ifdef USE_HAL_DRIVER
    FDCAN_HandleTypeDef *can = (FDCAN_HandleTypeDef *)hfdcan;
    FDCAN_FilterTypeDef filter = {0};
    filter.IdType       = FDCAN_STANDARD_ID;
    filter.FilterIndex  = 0;
    filter.FilterType   = FDCAN_FILTER_MASK;
    filter.FilterConfig = FDCAN_FILTER_TO_RXFIFO0;
    filter.FilterID1    = BUSGUARD_CAN_ID_COMMAND;
    filter.FilterID2    = 0x7FFu;
    if (HAL_FDCAN_ConfigFilter(can, &filter) != HAL_OK) {
        return false;
    }
    if (HAL_FDCAN_Start(can) != HAL_OK) {
        return false;
    }
    return (HAL_FDCAN_ActivateNotification(can, FDCAN_IT_RX_FIFO0_NEW_MESSAGE, 0u) == HAL_OK);
#else
    (void)hfdcan;
    return true;
#endif
}

void BusGuard_CAN_PackTelemetry(uint8_t out_16[16],
                                const INA229_Readings_t *meas,
                                const BusGuard_ProtState_t *prot) {
    memset(out_16, 0, 16u);

    /*
     * CAN-FD ID 0x120 (16-Byte CAN-FD, 500 kbps nominal / 2 Mbps data):
     *   Bytes  0..1 : Bus Voltage   (mV, uint16 big-endian)
     *   Bytes  2..5 : Load Current  (mA, int32  big-endian)
     *   Bytes  6..9 : Active Power  (mW, uint32 big-endian)
     *   Bytes 10..11: Die Temp      (0.1 C, int16 big-endian)
     *   Byte  12    : Status bitfield (bit0: gate_enabled, bit1: pwrgd, bits4..7: fault_state)
     *   Byte  13    : Event Code    (BusGuard_EventCode_t, uint8)
     *   Bytes 14..15: Alert Flags   (uint16 big-endian)
     */
    float p_clamped = (meas->power_w < 0.0f) ? 0.0f : meas->power_w;
    uint16_t v_mv   = _clamp_v_mv(meas->v_bus_v);
    int32_t  i_ma   = (int32_t)(meas->i_load_a * 1000.0f);
    uint32_t p_mw   = (uint32_t)(p_clamped * 1000.0f);
    int16_t  t_x10  = (int16_t)(meas->temp_c * 10.0f);

    out_16[0]  = (uint8_t)((v_mv >> 8) & 0xFFu);
    out_16[1]  = (uint8_t)(v_mv & 0xFFu);
    out_16[2]  = (uint8_t)(((uint32_t)i_ma >> 24) & 0xFFu);
    out_16[3]  = (uint8_t)(((uint32_t)i_ma >> 16) & 0xFFu);
    out_16[4]  = (uint8_t)(((uint32_t)i_ma >> 8) & 0xFFu);
    out_16[5]  = (uint8_t)((uint32_t)i_ma & 0xFFu);
    out_16[6]  = (uint8_t)((p_mw >> 24) & 0xFFu);
    out_16[7]  = (uint8_t)((p_mw >> 16) & 0xFFu);
    out_16[8]  = (uint8_t)((p_mw >> 8) & 0xFFu);
    out_16[9]  = (uint8_t)(p_mw & 0xFFu);
    out_16[10] = (uint8_t)(((uint16_t)t_x10 >> 8) & 0xFFu);
    out_16[11] = (uint8_t)((uint16_t)t_x10 & 0xFFu);
    out_16[12] = _encode_status(prot);
    out_16[13] = (uint8_t)prot->event_code;
    out_16[14] = (uint8_t)((prot->alert_flags >> 8) & 0xFFu);
    out_16[15] = (uint8_t)(prot->alert_flags & 0xFFu);
}

void BusGuard_CAN_PackEvent(uint8_t out_8[8],
                            const INA229_Readings_t *meas,
                            const BusGuard_ProtState_t *prot,
                            uint8_t seq) {
    uint16_t v_mv = _clamp_v_mv(meas->v_bus_v);
    out_8[0] = (uint8_t)prot->event_code;
    out_8[1] = (uint8_t)prot->fault_state;
    out_8[2] = (uint8_t)((prot->alert_flags >> 8) & 0xFFu);
    out_8[3] = (uint8_t)(prot->alert_flags & 0xFFu);
    out_8[4] = (uint8_t)((v_mv >> 8) & 0xFFu);
    out_8[5] = (uint8_t)(v_mv & 0xFFu);
    out_8[6] = seq;
    out_8[7] = _encode_status(prot);
}

void BusGuard_CAN_PackClassicTelemetry(uint8_t out_120[8],
                                       uint8_t out_123[8],
                                       const INA229_Readings_t *meas,
                                       const BusGuard_ProtState_t *prot,
                                       uint8_t seq) {
    memset(out_120, 0, 8u);
    memset(out_123, 0, 8u);

    uint16_t v_mv    = _clamp_v_mv(meas->v_bus_v);
    int16_t  i_10ma  = (int16_t)(meas->i_load_a * 100.0f); /* 10 mA/LSB */
    float    p_clamp = (meas->power_w < 0.0f) ? 0.0f : meas->power_w;
    uint16_t p_100mw = (uint16_t)(p_clamp * 10.0f);        /* 0.1 W/LSB */
    int16_t  t_x10   = (int16_t)(meas->temp_c * 10.0f);

    /* Classic 0x120 (8 bytes): V, I, status, event_code */
    out_120[0] = (uint8_t)((v_mv >> 8) & 0xFFu);
    out_120[1] = (uint8_t)(v_mv & 0xFFu);
    out_120[2] = (uint8_t)(((uint16_t)i_10ma >> 8) & 0xFFu);
    out_120[3] = (uint8_t)((uint16_t)i_10ma & 0xFFu);
    out_120[4] = _encode_status(prot);
    out_120[5] = (uint8_t)prot->event_code;

    /* Classic 0x123 (8 bytes): P, temp, alert_flags, seq */
    out_123[0] = (uint8_t)((p_100mw >> 8) & 0xFFu);
    out_123[1] = (uint8_t)(p_100mw & 0xFFu);
    out_123[2] = (uint8_t)(((uint16_t)t_x10 >> 8) & 0xFFu);
    out_123[3] = (uint8_t)((uint16_t)t_x10 & 0xFFu);
    out_123[4] = (uint8_t)((prot->alert_flags >> 8) & 0xFFu);
    out_123[5] = (uint8_t)(prot->alert_flags & 0xFFu);
    out_123[6] = seq;
}

#ifdef USE_HAL_DRIVER
static bool _send_frame(void *hfdcan, uint32_t id, uint32_t dlc, const uint8_t *data, bool fd_mode) {
    FDCAN_HandleTypeDef *can = (FDCAN_HandleTypeDef *)hfdcan;
    FDCAN_TxHeaderTypeDef tx = {0};
    tx.Identifier          = id;
    tx.IdType              = FDCAN_STANDARD_ID;
    tx.TxFrameType         = FDCAN_DATA_FRAME;
    tx.DataLength          = dlc;
    tx.ErrorStateIndicator = FDCAN_ESI_ACTIVE;
    tx.BitRateSwitch       = fd_mode ? FDCAN_BRS_ON : FDCAN_BRS_OFF;
    tx.FDFormat            = fd_mode ? FDCAN_FD_CAN : FDCAN_CLASSIC_CAN;
    tx.TxEventFifoControl  = FDCAN_NO_TX_EVENTS;
    return (HAL_FDCAN_AddMessageToTxFifoQ(can, &tx, (uint8_t *)data) == HAL_OK);
}
#endif

bool BusGuard_CAN_SendTelemetry(void *hfdcan,
                                const INA229_Readings_t *meas,
                                const BusGuard_ProtState_t *prot,
                                uint8_t seq) {
#if BUSGUARD_CAN_CLASSIC_MODE
    uint8_t b120[8];
    uint8_t b123[8];
    BusGuard_CAN_PackClassicTelemetry(b120, b123, meas, prot, seq);
#ifdef USE_HAL_DRIVER
    bool ok1 = _send_frame(hfdcan, BUSGUARD_CAN_ID_TELEMETRY, FDCAN_DLC_BYTES_8, b120, false);
    bool ok2 = _send_frame(hfdcan, BUSGUARD_CAN_ID_CLASSIC_EXT, FDCAN_DLC_BYTES_8, b123, false);
    return ok1 && ok2;
#else
    (void)hfdcan;
    return true;
#endif
#else
    (void)seq;
    uint8_t payload[16];
    BusGuard_CAN_PackTelemetry(payload, meas, prot);
#ifdef USE_HAL_DRIVER
    return _send_frame(hfdcan, BUSGUARD_CAN_ID_TELEMETRY, FDCAN_DLC_BYTES_16, payload, true);
#else
    (void)hfdcan;
    return true;
#endif
#endif
}

bool BusGuard_CAN_SendEvent(void *hfdcan,
                            const INA229_Readings_t *meas,
                            const BusGuard_ProtState_t *prot,
                            uint8_t seq) {
    uint8_t payload[8];
    BusGuard_CAN_PackEvent(payload, meas, prot, seq);
#ifdef USE_HAL_DRIVER
    bool fd = (BUSGUARD_CAN_CLASSIC_MODE == 0);
    return _send_frame(hfdcan, BUSGUARD_CAN_ID_EVENT, FDCAN_DLC_BYTES_8, payload, fd);
#else
    (void)hfdcan;
    return true;
#endif
}

void BusGuard_CAN_HandleCommandFrame(const uint8_t *rx_data, uint16_t len, BusGuard_ProtState_t *prot) {
    if (rx_data == NULL || prot == NULL || len == 0u) {
        return;
    }
    if (rx_data[0] == 0x01u && len >= 2u) {
        Protection_SetGate(prot, rx_data[1] != 0u);
    } else if (rx_data[0] == 0x02u) {
        Protection_ResetFault(prot);
    } else if (rx_data[0] == 0x03u && len >= 7u) {
        uint16_t ov_mv = (uint16_t)(((uint16_t)rx_data[1] << 8) | rx_data[2]);
        uint16_t uv_mv = (uint16_t)(((uint16_t)rx_data[3] << 8) | rx_data[4]);
        uint16_t oc_ma = (uint16_t)(((uint16_t)rx_data[5] << 8) | rx_data[6]);
        Protection_UpdateThresholds(prot,
                                    ov_mv / 1000.0f,
                                    uv_mv / 1000.0f,
                                    oc_ma / 1000.0f,
                                    prot->thresholds.oc_warn_ratio,
                                    prot->thresholds.temp_warn_c,
                                    prot->thresholds.temp_trip_c);
    }
}

void BusGuard_CAN_PollCommands(void *hfdcan, BusGuard_ProtState_t *prot) {
#ifdef USE_HAL_DRIVER
    FDCAN_HandleTypeDef *can = (FDCAN_HandleTypeDef *)hfdcan;
    FDCAN_RxHeaderTypeDef rx_hdr;
    uint8_t rx_data[64];

    while (HAL_FDCAN_GetRxFifoFillLevel(can, FDCAN_RX_FIFO0) > 0u) {
        if (HAL_FDCAN_GetRxMessage(can, FDCAN_RX_FIFO0, &rx_hdr, rx_data) != HAL_OK) {
            break;
        }
        if (rx_hdr.Identifier != BUSGUARD_CAN_ID_COMMAND) {
            continue;
        }
        BusGuard_CAN_HandleCommandFrame(rx_data, 8u, prot);
    }
#else
    (void)hfdcan;
    (void)prot;
#endif
}
