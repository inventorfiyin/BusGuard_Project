#ifndef RTT_TELEMETRY_H
#define RTT_TELEMETRY_H

#include "ina229.h"
#include "protection.h"
#include <stdint.h>

void RTT_Telemetry_Init(void);
void RTT_Telemetry_SendFrame(const INA229_Readings_t *meas,
                             const BusGuard_ProtState_t *prot,
                             uint32_t timestamp_ms,
                             uint8_t seq);
void RTT_Telemetry_PollCommands(BusGuard_ProtState_t *prot);

#endif /* RTT_TELEMETRY_H */
