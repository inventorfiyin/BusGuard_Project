#ifndef APP_MAIN_H
#define APP_MAIN_H

#include <stdint.h>

void BusGuard_AppInit(void *hspi1, void *hfdcan1);
void BusGuard_AppLoop(void);
void BusGuard_OnInaAlertExti(uint16_t gpio_pin);

#endif /* APP_MAIN_H */
