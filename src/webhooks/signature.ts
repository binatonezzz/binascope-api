import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Generate a new hex HMAC signing secret. */
export function generateSecret(): string {
  return randomBytes(32).toString('hex');
}

/**
 * Compute the HMAC-SHA256 signature over `<timestamp>.<body>`. Binding the
 * timestamp into the signed material prevents naive replay of an old payload.
 */
export function signPayload(
  secret: string,
  timestamp: number,
  body: string,
): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/** Build the `X-SorobanScope-Signature` header value. */
export function buildSignatureHeader(
  secret: string,
  timestamp: number,
  body: string,
): string {
  return `t=${timestamp},v1=${signPayload(secret, timestamp, body)}`;
}

/**
 * Verify a signature header. Exposed for consumers (and used in tests) so
 * receivers can reuse the exact verification the SDK documents.
 */
export function verifySignature(
  secret: string,
  header: string,
  body: string,
  toleranceSeconds = 300,
): boolean {
  const parts = new Map(
    header
      .split(',')
      .map((chunk) => chunk.split('=') as [string, string]),
  );
  const timestamp = Number(parts.get('t'));
  const provided = parts.get('v1');
  if (!Number.isFinite(timestamp) || !provided) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > toleranceSeconds) {
    return false;
  }

  const expected = Buffer.from(signPayload(secret, timestamp, body), 'hex');
  const actual = Buffer.from(provided, 'hex');
  return (
    expected.length === actual.length && timingSafeEqual(expected, actual)
  );
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
