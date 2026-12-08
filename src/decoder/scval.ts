import { scValToNative, xdr } from '@stellar/stellar-sdk';
import { bytesToHex } from '../common/bytes';

/**
 * Recursively convert a value produced by `scValToNative` into something that
 * can be stored in a Postgres `Json` column: `bigint` becomes a string (so
 * i128/u64 values keep full precision and stay JSON-serializable), byte arrays
 * become hex, and Map becomes a plain object.
 */
export function toJsonSafe(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return bytesToHex(value);
  }
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (value instanceof Map) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of value) out[String(key)] = toJsonSafe(val);
    return out;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = toJsonSafe(val);
    }
    return out;
  }
  return String(value);
}

/** Generic ScVal -> JSON conversion (the fallback when no spec matches). */
export function scValToJson(scv: xdr.ScVal): unknown {
  return toJsonSafe(scValToNative(scv));
}

/** Base64 XDR of an ScVal, as returned by the RPC. */
export function scValToBase64(scv: xdr.ScVal): string {
  return scv.toXDR('base64');
}

/** Parse a base64 XDR ScVal (e.g. from a stored event). */
export function scValFromBase64(base64: string): xdr.ScVal {
  return xdr.ScVal.fromXDR(base64, 'base64');
}

/** Return the string value of a symbol/string ScVal, or `null` otherwise. */
export function symbolOrString(scv: xdr.ScVal): string | null {
  if (scv.type === 'scvSymbol') return scv.value;
  if (scv.type === 'scvString') return scv.value;
  return null;
}
