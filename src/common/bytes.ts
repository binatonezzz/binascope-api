/**
 * Convert the many shapes a fixed-length byte value can take after being
 * decoded from XDR (Uint8Array, Buffer, number[] or a numeric-keyed object)
 * into a lowercase hex string.
 */
export function bytesToHex(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') {
    return value.startsWith('0x') ? value.slice(2).toLowerCase() : value.toLowerCase();
  }
  if (Buffer.isBuffer(value)) return value.toString('hex');
  if (value instanceof Uint8Array) return Buffer.from(value).toString('hex');
  if (Array.isArray(value)) return Buffer.from(value as number[]).toString('hex');
  if (typeof value === 'object') {
    const bytes = Object.keys(value as Record<string, number>)
      .sort((a, b) => Number(a) - Number(b))
      .map((key) => Number((value as Record<string, number>)[key]));
    return Buffer.from(bytes).toString('hex');
  }
  return String(value);
}

/** Encode a bigint (e.g. an i128 from XDR) without losing precision. */
export function bigintToString(value: bigint): string {
  return value.toString();
}
