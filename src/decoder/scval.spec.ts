import { xdr } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import {
  scValFromBase64,
  scValToBase64,
  scValToJson,
  symbolOrString,
  toJsonSafe,
} from './scval';

describe('toJsonSafe', () => {
  it('converts bigint to string (keeps precision)', () => {
    expect(toJsonSafe(9007199254740993n)).toBe('9007199254740993');
  });

  it('converts byte arrays to hex', () => {
    expect(toJsonSafe(new Uint8Array([0x01, 0x02]))).toBe('0102');
  });

  it('converts a Map to a plain object', () => {
    expect(toJsonSafe(new Map([['a', 1n]]))).toEqual({ a: '1' });
  });

  it('recurses into arrays and objects', () => {
    expect(toJsonSafe({ x: [1n, { y: 2n }] })).toEqual({ x: ['1', { y: '2' }] });
  });

  it('maps undefined to null', () => {
    expect(toJsonSafe(undefined)).toBeNull();
  });
});

describe('scVal <-> JSON helpers', () => {
  it('decodes a symbol ScVal to its string value', () => {
    expect(scValToJson(xdr.ScVal.scvSymbol('increment'))).toBe('increment');
  });

  it('round-trips an ScVal through base64 XDR', () => {
    const original = xdr.ScVal.scvU32(42);
    const parsed = scValFromBase64(scValToBase64(original));
    expect(scValToJson(parsed)).toBe(42);
  });
});

describe('symbolOrString', () => {
  it('returns the value of a symbol ScVal', () => {
    expect(symbolOrString(xdr.ScVal.scvSymbol('transfer'))).toBe('transfer');
  });

  it('returns the value of a string ScVal', () => {
    expect(symbolOrString(xdr.ScVal.scvString('hello'))).toBe('hello');
  });

  it('returns null for a non-string ScVal', () => {
    expect(symbolOrString(xdr.ScVal.scvU32(7))).toBeNull();
  });
});
