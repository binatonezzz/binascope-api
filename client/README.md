# @sorobanscope/client

Typed, dependency-free TypeScript client for the [SorobanScope](../README.md)
API. Query decoded Soroban events, manage webhook subscriptions, authenticate
with a Stellar wallet (SEP-10), and verify webhook signatures — with full types
and zero runtime dependencies.

## Install

```bash
npm install @sorobanscope/client
```

Requires Node 20+ (or any runtime with a global `fetch`).

## Quickstart

```ts
import { SorobanScopeClient } from '@sorobanscope/client';

const client = new SorobanScopeClient({ baseUrl: 'http://localhost:3001' });

// List indexed contracts
const contracts = await client.listContracts();

// Query decoded events for one contract, newest first, one page at a time
const page = await client.queryEvents({
  contractId: contracts[0].contractId,
  eventName: 'Increment',
  limit: 25,
});
console.log(page.data, page.nextCursor);
```

## Wallet auth + webhooks

```ts
import { SorobanScopeClient } from '@sorobanscope/client';

const client = new SorobanScopeClient({ baseUrl: 'http://localhost:3001' });

// 1. Ask the API for a SEP-10 challenge
const challenge = await client.createChallenge(account);

// 2. Sign `challenge.transaction` with Stellar Wallets Kit, then exchange it
const { token } = await client.verifyChallenge(account, signedXdr);
client.setToken(token);

// 3. Subscribe to a contract (returns the HMAC signing secret once)
const webhook = await client.createWebhook({
  contractId: 'CC44…',
  eventName: 'Increment', // omit for all events
  url: 'https://example.com/hooks/sorobanscope',
});
```

## Verifying webhook signatures

The same helper runs in Node, browsers and edge runtimes (WebCrypto based):

```ts
import { verifyWebhookSignature } from '@sorobanscope/client';

const ok = await verifyWebhookSignature({
  secret,
  header: req.header('x-sorobanscope-signature') ?? '',
  body: rawBody, // the exact bytes received
});
if (!ok) return res.sendStatus(400);
```

The signature header is `t=<unix-seconds>,v1=<hex-hmac-sha256>` and the signed
material is `<timestamp>.<body>`; timestamps outside a 300 second window are
rejected.

## API surface

| Method | Endpoint |
| --- | --- |
| `getHealth()` | `GET /health` |
| `listContracts()` | `GET /contracts` |
| `getContract(id)` | `GET /contracts/:id` |
| `queryEvents(params)` | `GET /events` |
| `getEvent(id)` | `GET /events/:id` |
| `createChallenge(account)` | `POST /auth/challenge` |
| `verifyChallenge(account, xdr)` | `POST /auth/verify` |
| `getMe()` | `GET /auth/me` |
| `createWebhook(input)` | `POST /webhooks` |
| `listWebhooks()` | `GET /webhooks` |
| `deleteWebhook(id)` | `DELETE /webhooks/:id` |
| `listDeliveries(id, limit?)` | `GET /webhooks/:id/deliveries` |

All authenticated methods require a token (set via the constructor or
`setToken`). Non-2xx responses throw `SorobanScopeApiError` with `status` and
`body`.

## License

Apache-2.0
