#include "ina229.h"
#include "board_pins.h"

#ifdef USE_HAL_DRIVER
#include "stm32g4xx_hal.h"
#endif

static float s_current_lsb = 0.0f;

static void _cs_low(void) {
#ifdef USE_HAL_DRIVER
    HAL_GPIO_WritePin(INA229_CS_PORT, INA229_CS_PIN, GPIO_PIN_RESET);
#endif
}

static void _cs_high(void) {
#ifdef USE_HAL_DRIVER
    HAL_GPIO_WritePin(INA229_CS_PORT, INA229_CS_PIN, GPIO_PIN_SET);
#endif
}

static bool _spi_read_reg(void *hspi, uint8_t reg, uint8_t *rx, uint16_t len) {
    uint8_t addr = (uint8_t)((reg << 2) | 0x01u); /* Bit 0 = 1 (Read) */
    _cs_low();
#ifdef USE_HAL_DRIVER
    SPI_HandleTypeDef *spi = (SPI_HandleTypeDef *)hspi;
    if (HAL_SPI_Transmit(spi, &addr, 1, 10) != HAL_OK ||
        HAL_SPI_Receive(spi, rx, len, 10) != HAL_OK) {
        _cs_high();
        return false;
    }
#else
    (void)hspi;
    (void)addr;
    for (uint16_t i = 0; i < len; ++i) {
        rx[i] = 0u;
    }
#endif
    _cs_high();
    return true;
}

static bool _spi_write_reg16(void *hspi, uint8_t reg, uint16_t val) {
    uint8_t frame[3] = {
        (uint8_t)(reg << 2),
        (uint8_t)((val >> 8) & 0xFFu),
        (uint8_t)(val & 0xFFu),
    };
    _cs_low();
#ifdef USE_HAL_DRIVER
    SPI_HandleTypeDef *spi = (SPI_HandleTypeDef *)hspi;
    bool ok = (HAL_SPI_Transmit(spi, frame, 3, 10) == HAL_OK);
#else
    (void)hspi;
    (void)frame;
    bool ok = true;
#endif
    _cs_high();
    return ok;
}

float INA229_ComputeCurrentLsb(float max_current_a) {
    return max_current_a / (float)(1u << 19); /* 20-bit signed */
}

uint16_t INA229_ComputeShuntCal(float current_lsb, float shunt_ohms) {
    /* SHUNT_CAL = 13107.2e6 * CURRENT_LSB * R_SHUNT (ADCRANGE = 0: +/-163.84 mV) */
    return (uint16_t)(13107.2e6f * current_lsb * shunt_ohms);
}

bool INA229_VerifyIds(uint16_t mfg_id, uint16_t dev_id) {
    return (mfg_id == INA229_EXPECTED_MFG_ID) &&
           ((dev_id >> 4) == (INA229_EXPECTED_DEV_ID >> 4));
}

void INA229_DecodeRaw(int32_t raw_vbus,
                      int32_t raw_curr,
                      uint32_t raw_pwr,
                      int16_t raw_temp,
                      uint64_t raw_eng,
                      float current_lsb,
                      INA229_Readings_t *out) {
    if (out == NULL) {
        return;
    }
    out->v_bus_v   = (float)raw_vbus * 195.3125e-6f; /* 195.3125 uV/LSB */
    out->i_load_a  = (float)raw_curr * current_lsb;
    out->power_w   = (float)raw_pwr * 3.2f * current_lsb;
    out->energy_wh = ((float)raw_eng * 16.0f * 3.2f * current_lsb) / 3600.0f;
    out->temp_c    = (float)raw_temp * 0.0078125f;   /* 7.8125 mC/LSB */
    out->valid     = true;
}

bool INA229_Init(void *hspi, float shunt_ohms, float max_current_a) {
    _cs_high();
    s_current_lsb = INA229_ComputeCurrentLsb(max_current_a);

    uint8_t mfg_buf[2] = {0};
    uint8_t id_buf[2]  = {0};
    if (!_spi_read_reg(hspi, INA229_REG_MANUFACTURER_ID, mfg_buf, 2) ||
        !_spi_read_reg(hspi, INA229_REG_DEVICE_ID, id_buf, 2)) {
        return false;
    }
    uint16_t mfg_id = (uint16_t)(((uint16_t)mfg_buf[0] << 8) | mfg_buf[1]);
    uint16_t dev_id = (uint16_t)(((uint16_t)id_buf[0] << 8) | id_buf[1]);
#ifdef USE_HAL_DRIVER
    if (!INA229_VerifyIds(mfg_id, dev_id)) {
        return false;
    }
#else
    (void)mfg_id;
    (void)dev_id;
#endif

    uint16_t shunt_cal = INA229_ComputeShuntCal(s_current_lsb, shunt_ohms);
    if (!_spi_write_reg16(hspi, INA229_REG_SHUNT_CAL, shunt_cal)) {
        return false;
    }
    /* Continuous bus + shunt + die temp conversion (MODE=0xF, CT=1052us, AVG=1) */
    return _spi_write_reg16(hspi, INA229_REG_ADC_CONFIG, 0xFB68u);
}

bool INA229_ReadTelemetry(void *hspi, INA229_Readings_t *out) {
    if (out == NULL) {
        return false;
    }
    uint8_t b_vbus[3] = {0};
    uint8_t b_curr[3] = {0};
    uint8_t b_pwr[3]  = {0};
    uint8_t b_temp[2] = {0};
    uint8_t b_eng[5]  = {0};

    if (!_spi_read_reg(hspi, INA229_REG_VBUS, b_vbus, 3) ||
        !_spi_read_reg(hspi, INA229_REG_CURRENT, b_curr, 3) ||
        !_spi_read_reg(hspi, INA229_REG_POWER, b_pwr, 3) ||
        !_spi_read_reg(hspi, INA229_REG_DIETEMP, b_temp, 2) ||
        !_spi_read_reg(hspi, INA229_REG_ENERGY, b_eng, 5)) {
        out->valid = false;
        return false;
    }

    uint32_t u_vbus = ((uint32_t)b_vbus[0] << 16) | ((uint32_t)b_vbus[1] << 8) | b_vbus[2];
    int32_t raw_vbus = (int32_t)(u_vbus >> 4);
    if (raw_vbus & 0x80000) {
        raw_vbus |= (int32_t)0xFFF00000;
    }

    uint32_t u_curr = ((uint32_t)b_curr[0] << 16) | ((uint32_t)b_curr[1] << 8) | b_curr[2];
    int32_t raw_curr = (int32_t)(u_curr >> 4);
    if (raw_curr & 0x80000) {
        raw_curr |= (int32_t)0xFFF00000;
    }

    uint32_t raw_pwr = ((uint32_t)b_pwr[0] << 16) | ((uint32_t)b_pwr[1] << 8) | b_pwr[2];
    int16_t raw_temp = (int16_t)(((uint16_t)b_temp[0] << 8) | b_temp[1]);

    uint64_t raw_eng = ((uint64_t)b_eng[0] << 32) | ((uint64_t)b_eng[1] << 24) |
                       ((uint64_t)b_eng[2] << 16) | ((uint64_t)b_eng[3] << 8) | b_eng[4];

    INA229_DecodeRaw(raw_vbus, raw_curr, raw_pwr, raw_temp, raw_eng, s_current_lsb, out);
    return true;
}

bool INA229_AlertTriggered(void) {
#ifdef USE_HAL_DRIVER
    /* PB2 = INA_ALERT (active-LOW open-drain with internal GPIO_PULLUP) */
    return (HAL_GPIO_ReadPin(INA229_ALERT_PORT, INA229_ALERT_PIN) == GPIO_PIN_RESET);
#else
    return false;
#endif
}
