import { describe, expect, it } from 'vitest';
import { bigintToString, bytesToHex } from './bytes';

describe('bytesToHex', () => {
  it('encodes a Uint8Array as lowercase hex', () => {
    expect(bytesToHex(new Uint8Array([0xde, 0xad, 0xbe, 0xef]))).toBe(
      'deadbeef',
    );
  });

  it('encodes a Node Buffer', () => {
    expect(bytesToHex(Buffer.from('0badc0de', 'hex'))).toBe('0badc0de');
  });

  it('encodes a number[]', () => {
    expect(bytesToHex([1, 2, 255])).toBe('0102ff');
  });

  it('encodes a numeric-keyed object in key order', () => {
    expect(bytesToHex({ 1: 0x22, 0: 0x11 })).toBe('1122');
  });

  it('normalises a 0x-prefixed hex string', () => {
    expect(bytesToHex('0xABCD')).toBe('abcd');
  });

  it('lowercases a plain hex string', () => {
    expect(bytesToHex('DEADBEEF')).toBe('deadbeef');
  });

  it('returns an empty string for null/undefined', () => {
    expect(bytesToHex(null)).toBe('');
    expect(bytesToHex(undefined)).toBe('');
  });
});

describe('bigintToString', () => {
  it('keeps full i128 precision', () => {
    expect(bigintToString(170141183460469231731687303715884105727n)).toBe(
      '170141183460469231731687303715884105727',
    );
  });
});
