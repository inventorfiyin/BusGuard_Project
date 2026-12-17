#include "SEGGER_RTT.h"
#include <string.h>

static char _acUpBuffer[BUFFER_SIZE_UP];
static char _acDownBuffer[BUFFER_SIZE_DOWN];

SEGGER_RTT_CB _SEGGER_RTT;

void SEGGER_RTT_Init(void) {
    SEGGER_RTT_CB *p = &_SEGGER_RTT;
    memset(p, 0, sizeof(*p));
    p->MaxNumUpBuffers   = SEGGER_RTT_MAX_NUM_UP_BUFFERS;
    p->MaxNumDownBuffers = SEGGER_RTT_MAX_NUM_DOWN_BUFFERS;

    p->aUp[0].sName        = "Terminal";
    p->aUp[0].pBuffer      = _acUpBuffer;
    p->aUp[0].SizeOfBuffer = sizeof(_acUpBuffer);
    p->aUp[0].WrOff        = 0;
    p->aUp[0].RdOff        = 0;
    p->aUp[0].Flags        = SEGGER_RTT_MODE_DEFAULT;

    p->aDown[0].sName        = "Terminal";
    p->aDown[0].pBuffer      = _acDownBuffer;
    p->aDown[0].SizeOfBuffer = sizeof(_acDownBuffer);
    p->aDown[0].WrOff        = 0;
    p->aDown[0].RdOff        = 0;
    p->aDown[0].Flags        = SEGGER_RTT_MODE_DEFAULT;

    /* Set magic ID last so host/pyOCD only matches after CB is initialized */
    memcpy(p->acID, "SEGGER RTT\0\0\0\0\0\0", 16);
}

static uint32_t _GetAvailWriteSpace(const SEGGER_RTT_BUFFER_UP *pRing) {
    uint32_t rd = pRing->RdOff;
    uint32_t wr = pRing->WrOff;
    if (rd <= wr) {
        return (pRing->SizeOfBuffer - 1u) - (wr - rd);
    }
    return (rd - wr) - 1u;
}

uint32_t SEGGER_RTT_Write(uint32_t BufferIndex, const void *pBuffer, uint32_t NumBytes) {
    if (BufferIndex >= (uint32_t)_SEGGER_RTT.MaxNumUpBuffers || pBuffer == NULL || NumBytes == 0u) {
        return 0u;
    }
    SEGGER_RTT_BUFFER_UP *pRing = &_SEGGER_RTT.aUp[BufferIndex];
    if (pRing->pBuffer == NULL) {
        return 0u;
    }

    uint32_t avail = _GetAvailWriteSpace(pRing);
    if (avail < NumBytes) {
        if (pRing->Flags == SEGGER_RTT_MODE_NO_BLOCK_SKIP) {
            return 0u;
        }
        NumBytes = avail;
    }

    const char *src = (const char *)pBuffer;
    uint32_t wr = pRing->WrOff;
    uint32_t rem = pRing->SizeOfBuffer - wr;

    if (NumBytes <= rem) {
        memcpy(pRing->pBuffer + wr, src, NumBytes);
        wr += NumBytes;
        if (wr == pRing->SizeOfBuffer) {
            wr = 0u;
        }
    } else {
        memcpy(pRing->pBuffer + wr, src, rem);
        memcpy(pRing->pBuffer, src + rem, NumBytes - rem);
        wr = NumBytes - rem;
    }
    __asm volatile("" ::: "memory");
    pRing->WrOff = wr;
    return NumBytes;
}

uint32_t SEGGER_RTT_WriteString(uint32_t BufferIndex, const char *s) {
    if (s == NULL) {
        return 0u;
    }
    return SEGGER_RTT_Write(BufferIndex, s, (uint32_t)strlen(s));
}

int32_t SEGGER_RTT_HasData(uint32_t BufferIndex) {
    if (BufferIndex >= (uint32_t)_SEGGER_RTT.MaxNumDownBuffers) {
        return 0;
    }
    const SEGGER_RTT_BUFFER_DOWN *pRing = &_SEGGER_RTT.aDown[BufferIndex];
    return (pRing->WrOff != pRing->RdOff) ? 1 : 0;
}

uint32_t SEGGER_RTT_Read(uint32_t BufferIndex, void *pBuffer, uint32_t BufferSize) {
    if (BufferIndex >= (uint32_t)_SEGGER_RTT.MaxNumDownBuffers || pBuffer == NULL || BufferSize == 0u) {
        return 0u;
    }
    SEGGER_RTT_BUFFER_DOWN *pRing = &_SEGGER_RTT.aDown[BufferIndex];
    uint32_t rd = pRing->RdOff;
    uint32_t wr = pRing->WrOff;
    if (rd == wr) {
        return 0u;
    }

    uint32_t avail = (wr >= rd) ? (wr - rd) : (pRing->SizeOfBuffer - rd + wr);
    uint32_t to_read = (avail < BufferSize) ? avail : BufferSize;
    char *dst = (char *)pBuffer;
    uint32_t rem = pRing->SizeOfBuffer - rd;

    if (to_read <= rem) {
        memcpy(dst, pRing->pBuffer + rd, to_read);
        rd += to_read;
        if (rd == pRing->SizeOfBuffer) {
            rd = 0u;
        }
    } else {
        memcpy(dst, pRing->pBuffer + rd, rem);
        memcpy(dst + rem, pRing->pBuffer, to_read - rem);
        rd = to_read - rem;
    }
    __asm volatile("" ::: "memory");
    pRing->RdOff = rd;
    return to_read;
}
