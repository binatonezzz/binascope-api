import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  buildSignatureHeader,
  generateSecret,
  signPayload,
  verifySignature,
} from './signature';

const SECRET = 'a'.repeat(64);

describe('generateSecret', () => {
  it('produces a 64-char hex string', () => {
    expect(generateSecret()).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('signPayload', () => {
  it('is deterministic for the same inputs', () => {
    expect(signPayload(SECRET, 1_700_000_000, '{"a":1}')).toBe(
      signPayload(SECRET, 1_700_000_000, '{"a":1}'),
    );
  });

  it('changes when the body changes', () => {
    expect(signPayload(SECRET, 1_700_000_000, '{"a":1}')).not.toBe(
      signPayload(SECRET, 1_700_000_000, '{"a":2}'),
    );
  });
});

describe('verifySignature', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a header it produced', () => {
    const now = Math.floor(Date.now() / 1000);
    const body = '{"event":"Increment"}';
    const header = buildSignatureHeader(SECRET, now, body);
    expect(verifySignature(SECRET, header, body)).toBe(true);
  });

  it('rejects a tampered body', () => {
    const now = Math.floor(Date.now() / 1000);
    const header = buildSignatureHeader(SECRET, now, '{"a":1}');
    expect(verifySignature(SECRET, header, '{"a":2}')).toBe(false);
  });

  it('rejects a stale timestamp outside the tolerance window', () => {
    const stale = Math.floor(Date.now() / 1000) - 10_000;
    const header = buildSignatureHeader(SECRET, stale, 'body');
    expect(verifySignature(SECRET, header, 'body')).toBe(false);
  });

  it('rejects a malformed header', () => {
    expect(verifySignature(SECRET, 'garbage', 'body')).toBe(false);
  });
});
