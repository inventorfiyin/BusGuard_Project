export function decodeCanPayload(id, dataHex) {
  if (!dataHex) return "—";
  const bytes = dataHex
    .trim()
    .split(/\s+/)
    .map((h) => parseInt(h, 16));

  if (id === "0x120" && bytes.length >= 13 && bytes.every((b) => !Number.isNaN(b))) {
    const vBus = ((bytes[0] << 8) | bytes[1]) / 1000;

    // Bytes 2..5: int32 mA (big-endian)
    let iRaw = ((bytes[2] << 24) | (bytes[3] << 16) | (bytes[4] << 8) | bytes[5]) | 0;
    const iLoad = iRaw / 1000;

    // Bytes 6..9: uint32 mW (big-endian)
    const pRaw = (((bytes[6] << 24) >>> 0) + ((bytes[7] << 16) | (bytes[8] << 8) | bytes[9])) >>> 0;
    const power = pRaw / 1000;

    // Bytes 10..11: int16 0.1 C (big-endian)
    let tempRaw = (bytes[10] << 8) | bytes[11];
    if (tempRaw & 0x8000) tempRaw -= 0x10000;
    const temp = tempRaw / 10;

    // Byte 12: bit0=gate, bit1=pwrgd, bits4..7=fault_code
    const status = bytes[12];
    const gate = Boolean(status & 0x01);
    const pwrgd = Boolean(status & 0x02);
    const faultCode = (status >> 4) & 0x0f;
    const faultNames = ["OK", "OC", "OV", "UV"];
    const faultLabel = faultNames[faultCode] ?? `F${faultCode}`;

    return `V=${vBus.toFixed(2)}V  I=${iLoad.toFixed(2)}A  P=${power.toFixed(1)}W  T=${temp.toFixed(1)}°C  GATE=${gate ? 1 : 0}  PWRGD=${pwrgd ? 1 : 0}  [${faultLabel}]`;
  }

  return `${bytes.length} bytes`;
}
