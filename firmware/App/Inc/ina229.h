#ifndef INA229_H
#define INA229_H

#include <stdbool.h>
#include <stdint.h>

#define INA229_REG_CONFIG           0x00u
#define INA229_REG_ADC_CONFIG       0x01u
#define INA229_REG_SHUNT_CAL        0x02u
#define INA229_REG_VSHUNT           0x04u
#define INA229_REG_VBUS             0x05u
#define INA229_REG_DIETEMP          0x06u
#define INA229_REG_CURRENT          0x07u
#define INA229_REG_POWER            0x08u
#define INA229_REG_ENERGY           0x09u
#define INA229_REG_DIAG_ALRT        0x0Bu
#define INA229_REG_MANUFACTURER_ID  0x3Eu
#define INA229_REG_DEVICE_ID        0x3Fu

#define INA229_EXPECTED_MFG_ID      0x5449u  /* "TI" */
#define INA229_EXPECTED_DEV_ID      0x2291u  /* INA229 */

typedef struct {
    float v_bus_v;
    float i_load_a;
    float power_w;
    float energy_wh;
    float temp_c;
    bool  valid;
} INA229_Readings_t;

float    INA229_ComputeCurrentLsb(float max_current_a);
uint16_t INA229_ComputeShuntCal(float current_lsb, float shunt_ohms);
bool     INA229_VerifyIds(uint16_t mfg_id, uint16_t dev_id);
void     INA229_DecodeRaw(int32_t raw_vbus,
                          int32_t raw_curr,
                          uint32_t raw_pwr,
                          int16_t raw_temp,
                          uint64_t raw_eng,
                          float current_lsb,
                          INA229_Readings_t *out);

bool INA229_Init(void *hspi, float shunt_ohms, float max_current_a);
bool INA229_ReadTelemetry(void *hspi, INA229_Readings_t *out);
bool INA229_AlertTriggered(void);

static inline bool INA229_ReadAll(void *hspi, INA229_Readings_t *out) {
    return INA229_ReadTelemetry(hspi, out);
}

#endif /* INA229_H */
