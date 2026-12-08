/**
 * Webhook signature helpers, shared by the API (sender) and subscribers
 * (receivers). Implemented with WebCrypto so the same code runs in Node 20+,
 * browsers and edge runtimes.
 *
 * The signed material is `<timestamp>.<body>`; the header is
 * `t=<unix-seconds>,v1=<hex-hmac-sha256>`.
 */

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  let out = '';
  for (const byte of new Uint8Array(buffer)) {
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

/** Compute the hex HMAC-SHA256 signature for a timestamp and body. */
export async function computeSignature(
  secret: string,
  timestamp: number,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${timestamp}.${body}`),
  );
  return toHex(signature);
}

/** Length-independent, timing-safe string comparison. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export interface VerifyWebhookSignatureOptions {
  /** The webhook's signing secret. */
  secret: string;
  /** The `X-SorobanScope-Signature` header value. */
  header: string;
  /** The raw request body, exactly as received. */
  body: string;
  /** Reject signatures older than this many seconds (default 300). */
  toleranceSeconds?: number;
  /** Current time in epoch seconds (defaults to `Date.now()`). */
  now?: number;
}

/**
 * Verify an incoming SorobanScope webhook signature.
 *
 * @example
 * ```ts
 * const ok = await verifyWebhookSignature({
 *   secret,
 *   header: req.header('x-sorobanscope-signature') ?? '',
 *   body: rawBody,
 * });
 * if (!ok) return res.sendStatus(400);
 * ```
 */
export async function verifyWebhookSignature(
  options: VerifyWebhookSignatureOptions,
): Promise<boolean> {
  const { secret, header, body, toleranceSeconds = 300 } = options;
  const now = options.now ?? Math.floor(Date.now() / 1000);

  const parts = new Map<string, string>();
  for (const chunk of header.split(',')) {
    const index = chunk.indexOf('=');
    if (index === -1) continue;
    parts.set(chunk.slice(0, index), chunk.slice(index + 1));
  }

  const timestamp = Number(parts.get('t'));
  const provided = parts.get('v1');
  if (!Number.isFinite(timestamp) || !provided) return false;
  if (Math.abs(now - timestamp) > toleranceSeconds) return false;

  const expected = await computeSignature(secret, timestamp, body);
  return timingSafeEqual(expected, provided);
}
