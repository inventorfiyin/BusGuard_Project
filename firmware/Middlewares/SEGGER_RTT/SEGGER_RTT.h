#ifndef SEGGER_RTT_H
#define SEGGER_RTT_H

#include "SEGGER_RTT_Conf.h"
#include <stdint.h>

typedef struct {
    const char *sName;
    char       *pBuffer;
    uint32_t    SizeOfBuffer;
    volatile uint32_t WrOff;
    volatile uint32_t RdOff;
    uint32_t    Flags;
} SEGGER_RTT_BUFFER_UP;

typedef struct {
    const char *sName;
    char       *pBuffer;
    uint32_t    SizeOfBuffer;
    volatile uint32_t WrOff;
    volatile uint32_t RdOff;
    uint32_t    Flags;
} SEGGER_RTT_BUFFER_DOWN;

typedef struct {
    char                    acID[16];
    int32_t                 MaxNumUpBuffers;
    int32_t                 MaxNumDownBuffers;
    SEGGER_RTT_BUFFER_UP    aUp[SEGGER_RTT_MAX_NUM_UP_BUFFERS];
    SEGGER_RTT_BUFFER_DOWN  aDown[SEGGER_RTT_MAX_NUM_DOWN_BUFFERS];
} SEGGER_RTT_CB;

extern SEGGER_RTT_CB _SEGGER_RTT;

void     SEGGER_RTT_Init(void);
uint32_t SEGGER_RTT_Write(uint32_t BufferIndex, const void *pBuffer, uint32_t NumBytes);
uint32_t SEGGER_RTT_WriteString(uint32_t BufferIndex, const char *s);
uint32_t SEGGER_RTT_Read(uint32_t BufferIndex, void *pBuffer, uint32_t BufferSize);
int32_t  SEGGER_RTT_HasData(uint32_t BufferIndex);

#endif /* SEGGER_RTT_H */
