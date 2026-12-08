<!--
Suggested GitHub repository description (copy into the "Description" field):
Open-source Soroban event indexer, decoder and webhook service — register a contract, get decoded queryable events and signed webhooks without writing an indexer.

Suggested GitHub topics (copy into the "Topics" field):
stellar, soroban, event-indexer, indexer, webhooks, rest-api, nestjs, prisma, postgresql, typescript, blockchain, web3, sdk
-->

# SorobanScope API

> Multi-contract Soroban event indexer, spec-based decoder, query API and webhook service — the backend behind [SorobanScope](https://github.com/sorobanscope).

[![CI](https://github.com/sorobanscope/sorobanscope-api/actions/workflows/ci.yml/badge.svg)](https://github.com/sorobanscope/sorobanscope-api/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

---

## The problem

Soroban emits rich, structured on-chain events, but consuming them means writing an indexer: polling `getEvents`, tracking a cursor per contract, and hand-decoding XDR `ScVal`s into something an application can use. Every team rebuilds this. SorobanScope makes it a service: register a contract once and get **decoded, queryable events and HMAC-signed webhooks** — no indexer to run.

## Why Stellar / Soroban specifically

- Soroban's `getEvents` RPC returns **structured** events (topics + data), but they are XDR — and the key to decoding them is the contract's **spec**, which Soroban embeds in the Wasm and exposes via `Spec.fromWasm`. That makes a *generic* decoder possible.
- The **contract spec v0** (`#[contractevent]`) is standardised, so one decoder serves every contract.
- RPC only retains a bounded ledger window, so a durable, cursor-based indexer is a real requirement, not a convenience.

## Architecture

```mermaid
flowchart LR
    subgraph chain [Stellar testnet]
        REG[Registry contract]
        C1[Registered contract A]
        C2[Registered contract B]
    end

    subgraph api [sorobanscope-api]
        RC[Registry reconciler] --> IDX[IndexerService]
        IDX -- "getEvents cursor" --> RPC[(Soroban RPC)]
        SPEC[DecoderService / Spec.fromWasm] --- IDX
        IDX --> DB[(PostgreSQL)]
        DB --> Q[Query API]
        DB --> WH[Webhook dispatcher]
    end

    REG -- "list()" --> RC
    RPC --- C1
    RPC --- C2
    Q --> WEB[sorobanscope-web]
    WH -- "HMAC-signed POST" --> SUB[Subscriber endpoint]
    CLI[@sorobanscope/client SDK] --> Q

    classDef c fill:#0f172a,stroke:#38bdf8,color:#e2e8f0;
    class REG,C1,C2 c;
```

## How it works

1. **Reconcile** — every N ticks the indexer reads the on-chain [registry contract](https://github.com/sorobanscope/sorobanscope-contracts) (`list(start, limit)`) and upserts the contracts it finds.
2. **Index** — for each active contract it polls `getEvents` with a **persisted per-contract cursor**, decodes each event and upserts it **idempotently** (by RPC event id), then advances the cursor. Restarts resume exactly where they left off.
3. **Decode** — the decoder loads the contract spec from its Wasm and calls `spec.parseEvent(topics, value)` for a typed, named result, falling back to a generic `ScVal → JSON` conversion when a contract has no spec (so unknown contracts still yield useful data).
4. **Query** — `GET /events` exposes filters (contract, event name, ledger range, decoded topic) with cursor pagination.
5. **Notify** — webhooks are delivered with an HMAC-SHA256 signature, exponential backoff and a full delivery log; pending deliveries are resumed on boot.

## Quickstart

```bash
# 1. start PostgreSQL
docker compose up -d postgres

# 2. configure the environment
cp .env.example .env

# 3. install dependencies
pnpm install

# 4. apply migrations and seed the example contracts
pnpm prisma:migrate && pnpm seed

# 5. run the API (indexer + query API + Swagger)
pnpm start:dev
```

Then open:

- API: http://localhost:3001/api
- OpenAPI / Swagger UI: http://localhost:3001/docs
- Health: http://localhost:3001/api/health

The indexer starts immediately and begins backfilling events for the registered testnet contracts within the RPC retention window.

## Configuration

Every variable is documented in [`.env.example`](./.env.example) and validated at boot by [`src/config/configuration.ts`](./src/config/configuration.ts) (a bad value fails fast with a readable message). Highlights:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | local compose URL | PostgreSQL connection string |
| `STELLAR_RPC_URL` | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint |
| `REGISTRY_CONTRACT_ID` | testnet registry | Registry to reconcile contracts from |
| `INDEXER_ENABLED` | `true` | Turn the background indexer on/off |
| `INDEXER_POLL_INTERVAL_MS` | `5000` | Tick interval |
| `JWT_SECRET` | `dev-only-change-me` | Signs session JWTs **and derives the SEP-10 server key** |

## HTTP API

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | Liveness + database probe |
| `GET` | `/api/contracts` | — | Contracts known to the indexer |
| `GET` | `/api/contracts/:contractId` | — | Contract detail + indexing stats |
| `GET` | `/api/events` | — | Query events (filters + cursor pagination) |
| `GET` | `/api/events/:id` | — | One event, including raw XDR |
| `POST` | `/api/auth/challenge` | — | SEP-10 challenge transaction |
| `POST` | `/api/auth/verify` | — | Verify signature, issue a JWT |
| `GET` | `/api/auth/me` | Bearer | Current account |
| `POST` | `/api/webhooks` | Bearer | Subscribe to a contract |
| `GET` | `/api/webhooks` | Bearer | List your subscriptions |
| `DELETE` | `/api/webhooks/:id` | Bearer | Delete a subscription |
| `GET` | `/api/webhooks/:id/deliveries` | Bearer | Delivery log |

Full request/response schemas are generated from the DTOs and served at `/docs`.

### Webhook signing

Each delivery is a `POST` with these headers:

```
X-SorobanScope-Event: Increment
X-SorobanScope-Delivery: <delivery id>
X-SorobanScope-Signature: t=<unix-seconds>,v1=<hex-hmac-sha256>
```

The signed material is `<timestamp>.<raw body>`. Reject stale timestamps (the SDK helper uses a 300 second window):

```ts
import { verifyWebhookSignature } from '@sorobanscope/client';

const ok = await verifyWebhookSignature({ secret, header, body: rawBody });
```

## Typed client SDK

A dependency-free, fully typed client lives in [`client/`](./client) and publishes as
`@sorobanscope/client`:

```ts
import { SorobanScopeClient } from '@sorobanscope/client';

const client = new SorobanScopeClient({ baseUrl: 'http://localhost:3001' });
const page = await client.queryEvents({ eventName: 'Increment', limit: 25 });
```

See [`client/README.md`](./client/README.md) for the full surface.

## Testnet reference contracts

The indexer is pointed at the [SorobanScope registry](https://github.com/sorobanscope/sorobanscope-contracts) on testnet. Those contracts are registered and therefore indexed by default:

| Contract | ID |
| --- | --- |
| registry | `CBLDZCP2KRL5HZCFTK3SLZBEP7DBY7WRG6VXJFVTKQKNFA3CFG7U63LQ` |
| counter | `CC44KTUVSOBTO24OXDAHLYAWLFIXBRQZVWYEG4FMBWPUZ3M55BJ2XASJ` |
| token-events | `CAXHLLPH6NUGJ2GZCUYRHJT32TJX6MXK32V6T3NCFZ3B3ZWUQSCFQQIZ` |

## Development

```bash
pnpm lint            # ESLint
pnpm typecheck       # tsc --noEmit
pnpm test            # Vitest unit tests (no database required)
pnpm test:integration # Vitest integration tests (needs docker compose postgres)
pnpm build           # nest build
pnpm --filter @sorobanscope/client build   # build the SDK
```

## Screenshots

> Replace these placeholders with real captures.

| | |
| --- | --- |
| ![Decoded event feed](docs/images/decoded-events.png) | ![Webhook delivery log](docs/images/webhook-deliveries.png) |

## Roadmap

- [x] Multi-contract indexer with per-contract, restart-safe cursors
- [x] Spec-based decoding with a generic `ScVal` fallback
- [x] Cursor-paginated query API + OpenAPI docs
- [x] HMAC-signed webhooks with retries, backoff and a delivery log
- [x] SEP-10 wallet auth (JWT) and a typed client SDK
- [ ] Human-readable `subscribe`/`unsubscribe` for SAC `transfer` by `from`/`to`
- [ ] GraphQL endpoint in front of the events table
- [ ] Reorg-safe ledger finality tracking
- [ ] Prometheus metrics + OpenTelemetry traces
- [ ] Publish `@sorobanscope/client` to npm
- [ ] Horizontal scale-out with a Postgres advisory lock per contract

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md). A backlog of well-scoped issues lives in [`ISSUES.md`](./ISSUES.md).

## License

Apache-2.0 — see [`LICENSE`](./LICENSE).
