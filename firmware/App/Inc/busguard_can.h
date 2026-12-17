#ifndef BUSGUARD_CAN_H
#define BUSGUARD_CAN_H

#include "ina229.h"
#include "protection.h"
#include <stdbool.h>
#include <stdint.h>

#define BUSGUARD_CAN_ID_TELEMETRY   0x120u
#define BUSGUARD_CAN_ID_COMMAND     0x121u
#define BUSGUARD_CAN_ID_EVENT       0x122u
#define BUSGUARD_CAN_ID_CLASSIC_EXT 0x123u

bool BusGuard_CAN_Init(void *hfdcan);
void BusGuard_CAN_PackTelemetry(uint8_t out_16[16],
                                const INA229_Readings_t *meas,
                                const BusGuard_ProtState_t *prot);
void BusGuard_CAN_PackEvent(uint8_t out_8[8],
                            const INA229_Readings_t *meas,
                            const BusGuard_ProtState_t *prot,
                            uint8_t seq);
void BusGuard_CAN_PackClassicTelemetry(uint8_t out_120[8],
                                       uint8_t out_123[8],
                                       const INA229_Readings_t *meas,
                                       const BusGuard_ProtState_t *prot,
                                       uint8_t seq);
bool BusGuard_CAN_SendTelemetry(void *hfdcan,
                                const INA229_Readings_t *meas,
                                const BusGuard_ProtState_t *prot,
                                uint8_t seq);
bool BusGuard_CAN_SendEvent(void *hfdcan,
                            const INA229_Readings_t *meas,
                            const BusGuard_ProtState_t *prot,
                            uint8_t seq);
void BusGuard_CAN_HandleCommandFrame(const uint8_t *rx_data, uint16_t len, BusGuard_ProtState_t *prot);
void BusGuard_CAN_PollCommands(void *hfdcan, BusGuard_ProtState_t *prot);

#endif /* BUSGUARD_CAN_H */
