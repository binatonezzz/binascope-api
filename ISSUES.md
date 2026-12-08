# SorobanScope API — Issue Backlog

> **Draft only.** These are scoped issues for maintainers to review and post manually.
> Do **not** treat this file as the tracker; it is a planning document.
> Complexity is a rough size estimate: **Trivial** (hours), **Medium** (a day or two), **High** (several days).

---

### 1. Add a global indexer checkpoint and expose indexing lag

**Context.** The indexer tracks a cursor per contract, but there is no single "we are N ledgers behind" signal. Operators cannot tell whether the indexer is healthy or backlogged.

**Acceptance criteria**
- [ ] A `GET /api/stats` (or `/api/health` field) reports `latestLedger`, `minIndexedLedger`, `lagLedgers`.
- [ ] Computed from `IndexerCursor.lastLedger` across active contracts.
- [ ] Unit test for the aggregation with mocked Prisma.

**Files:** `src/contracts/contracts.service.ts`, `src/contracts/contracts.controller.ts`, `src/indexer/indexer.service.ts`
**Complexity:** Medium

---

### 2. Expose Prometheus metrics

**Context.** There is no metrics endpoint, so there is nothing to alert on in production.

**Acceptance criteria**
- [ ] `GET /metrics` (outside the `/api` prefix, no auth) in Prometheus text format.
- [ ] Metrics: events indexed (counter, by contract), indexer tick duration, webhook deliveries by status, query API latency.
- [ ] Toggle with a `METRICS_ENABLED` env var wired into `configuration.ts` and `.env.example`.

**Files:** `src/`, `src/config/configuration.ts`, `.env.example`
**Complexity:** Medium

---

### 3. Reorg-safe ledger finality tracking

**Context.** The indexer upserts events as soon as they appear. On a ledger reorg (or when `inSuccessfulContractCall` flips), stored rows can become wrong and remain wrong.

**Acceptance criteria**
- [ ] Track a `finalityLag` (e.g. only treat ledgers older than N as final).
- [ ] Re-scan the last N ledgers each tick and reconcile stored events (insert/delete).
- [ ] Document the trade-off in the README.
- [ ] Test proving a rolled-back event is removed.

**Files:** `src/indexer/indexer.service.ts`, `src/config/configuration.ts`
**Complexity:** High

---

### 4. Decode SAC `transfer` into `from`/`to`/`amount`

**Context.** Stellar Asset Contract `transfer` events carry `from`/`to` addresses that the generic decoder surfaces as raw strings. A human-readable form (with a memo when present) makes the explorer far more useful.

**Acceptance criteria**
- [ ] Detect the SAC `transfer` event shape and emit `{ from, to, amount, asset }`.
- [ ] Works for both classic-account and contract addresses.
- [ ] Fall back to the generic decode when the shape is unexpected.
- [ ] Unit tests for classic transfer, contract transfer and an unexpected shape.

**Files:** `src/decoder/decoder.service.ts`, `src/decoder/scval.ts`
**Complexity:** Medium

---

### 5. Postgres advisory lock so multiple replicas can run safely

**Context.** Two API processes would both run the indexer and race on cursors. Scaling out currently requires manual coordination.

**Acceptance criteria**
- [ ] Acquire a `pg_try_advisory_lock` per contract (or globally) before polling.
- [ ] A replica that fails to lock skips that contract this tick.
- [ ] `INDEXER_ENABLED=false` still works for pure read replicas.
- [ ] Integration test with two Prisma clients.

**Files:** `src/indexer/indexer.service.ts`, `src/prisma/prisma.service.ts`
**Complexity:** High

---

### 6. Manual webhook redelivery

**Context.** When a subscriber fixes their endpoint after a failed delivery, there is no way to replay the missed events.

**Acceptance criteria**
- [ ] `POST /api/webhooks/:id/deliveries/:deliveryId/redeliver` resets a delivery to `pending` and re-runs it.
- [ ] (Stretch) `POST /api/webhooks/:id/redeliver` to redeliver everything `failed`.
- [ ] Guarded by `JwtAuthGuard` and ownership-checked.
- [ ] Delivery log reflects the new attempt.

**Files:** `src/webhooks/webhooks.controller.ts`, `src/webhooks/webhooks.service.ts`, `src/webhooks/webhook-dispatcher.service.ts`
**Complexity:** Medium

---

### 7. Encrypt webhook signing secrets at rest

**Context.** Signing secrets are stored as plaintext. A database leak compromises every subscriber's signature verification.

**Acceptance criteria**
- [ ] Secrets encrypted with AES-256-GCM using a `WEBHOOK_SECRET_KEY` env var.
- [ ] Transparent decrypt on read in the dispatcher.
- [ ] Migration for existing rows (or documented re-issue).
- [ ] Test for encrypt/decrypt round-trip.

**Files:** `src/webhooks/`, `prisma/schema.prisma`, `src/config/configuration.ts`
**Complexity:** High

---

### 8. Add `txHash` filter to `GET /api/events`

**Context.** Support requests usually cite a transaction hash. Today there is no way to look events up by it.

**Acceptance criteria**
- [ ] `txHash` query param, validated (`64` hex chars).
- [ ] A supporting index on `tx_hash`.
- [ ] Unit test asserting the `where` clause.

**Files:** `src/events/dto/query-events.dto.ts`, `src/events/events.service.ts`, `prisma/schema.prisma`
**Complexity:** Trivial

---

### 9. On-demand backfill endpoint

**Context.** To re-index a contract (e.g. after a decoder fix) you must currently delete its cursor by hand.

**Acceptance criteria**
- [ ] `POST /api/contracts/:contractId/backfill` resets the cursor to a given ledger (clamped to the retention floor).
- [ ] Validates the ledger is within the RPC retention window.
- [ ] Guarded and rate-limited.
- [ ] Documented behaviour when the floor is older than retention.

**Files:** `src/contracts/contracts.controller.ts`, `src/contracts/contracts.service.ts`, `src/indexer/indexer.service.ts`
**Complexity:** Medium

---

### 10. Support multiple registries

**Context.** `REGISTRY_CONTRACT_ID` is a single value. A mainnet deployment may want to index several registries (e.g. per ecosystem).

**Acceptance criteria**
- [ ] Accept a comma-separated list of registry contract ids.
- [ ] `reconcileFromRegistry` merges entries from all of them, de-duplicated by `contractId`.
- [ ] Registry source recorded on the `Contract` row.

**Files:** `src/config/configuration.ts`, `src/stellar/registry.service.ts`, `src/contracts/contracts.service.ts`
**Complexity:** Medium

---

### 11. Global (non-contract-scoped) stats endpoint

**Context.** The explorer home page needs totals without fetching every contract.

**Acceptance criteria**
- [ ] `GET /api/stats` returns `contractCount`, `eventCount`, `eventsLast24h`, `topEventNames`.
- [ ] Single aggregate query (no N+1).
- [ ] OpenAPI schema documented.

**Files:** `src/contracts/contracts.controller.ts`, `src/contracts/contracts.service.ts`
**Complexity:** Trivial

---

### 12. Cache contract and event reads

**Context.** Contract detail and recent-event reads hit Postgres on every request, even though they change slowly.

**Acceptance criteria**
- [ ] `Cache-Control` / `ETag` headers on `GET /contracts` and `GET /contracts/:id`.
- [ ] `304` responses on matching `If-None-Match`.
- [ ] Integration test asserting the header round-trip.

**Files:** `src/contracts/contracts.controller.ts`
**Complexity:** Trivial

---

### 13. Contract spec cache invalidation on upgrade

**Context.** `DecoderService` memoizes the spec forever. When a contract is upgraded (new events), decoding keeps using the stale spec until restart.

**Acceptance criteria**
- [ ] Periodically (or on a failed `parseEvent`) re-fetch and compare the Wasm hash; invalidate on change.
- [ ] Invalidating only re-fetches when the hash changed (avoid request storms).
- [ ] Test proving a changed hash invalidates the cached spec.

**Files:** `src/decoder/decoder.service.ts`, `src/stellar/rpc.service.ts`
**Complexity:** Medium

---

### 14. Structured logging with request ids

**Context.** Logs are unstructured and cannot be correlated across an indexer tick and its webhook deliveries.

**Acceptance criteria**
- [ ] JSON logs in production, pretty in dev.
- [ ] A `requestId` on HTTP requests and a `tickId`/`contractId` on indexer logs.
- [ ] Webhook delivery logs carry both `deliveryId` and `eventId`.

**Files:** `src/main.ts`, `src/indexer/indexer.service.ts`, `src/webhooks/webhook-dispatcher.service.ts`
**Complexity:** Medium

---

### 15. Publish `@sorobanscope/client` to npm

**Context.** The SDK lives in `client/` but is not published, so external consumers cannot `npm install` it.

**Acceptance criteria**
- [ ] A `release` workflow that builds and publishes on a `v*` tag (with provenance).
- [ ] `package.json` metadata complete (repository, homepage, bugs).
- [ ] A smoke test that imports the built ESM bundle.

**Files:** `client/package.json`, `.github/workflows/`
**Complexity:** Medium

---

### 16. Production Dockerfile + compose service for the API

**Context.** `docker-compose.yml` only runs Postgres. There is no container image for the API itself.

**Acceptance criteria**
- [ ] Multi-stage `Dockerfile` producing a small runtime image.
- [ ] `api` service in `docker-compose.yml` depending on a healthy `postgres`.
- [ ] Runs `prisma migrate deploy` before starting.
- [ ] Healthcheck hits `/api/health`.

**Files:** `Dockerfile`, `docker-compose.yml`, `.dockerignore`
**Complexity:** Medium

---

### 17. Integration tests for the webhook dispatcher

**Context.** Unit tests cover `enqueueForEvents`, but delivery (retries, backoff, signature header, delivery-log writes) is only exercised by hand.

**Acceptance criteria**
- [ ] A test HTTP server that fails N times then succeeds.
- [ ] Assertions: retry count, backoff, `status` transitions, correct signature header.
- [ ] Runs in the integration suite against the compose database.

**Files:** `test/integration/`
**Complexity:** Medium

---

### 18. Bounded, configurable webhook request timeout

**Context.** `requestTimeoutMs` is hard-coded to 10s. Slow-but-alive subscribers would benefit from a lower default.

**Acceptance criteria**
- [ ] `WEBHOOK_REQUEST_TIMEOUT_MS` env var (default 10000) in `configuration.ts` and `.env.example`.
- [ ] Used by the dispatcher's `AbortSignal`.
- [ ] Unit test asserting a timed-out attempt is retried.

**Files:** `src/config/configuration.ts`, `src/webhooks/webhook-dispatcher.service.ts`, `.env.example`
**Complexity:** Trivial

---

### 19. Paginate `GET /api/contracts`

**Context.** `/contracts` returns everything. As the registry grows this becomes a large, unbounded response.

**Acceptance criteria**
- [ ] `cursor` + `limit` params mirroring `/events`.
- [ ] Response shaped as `{ data, nextCursor, hasMore }`.
- [ ] Update `client` types and `ContractsController` docs.

**Files:** `src/contracts/contracts.controller.ts`, `src/contracts/contracts.service.ts`, `client/src/`
**Complexity:** Trivial

---

### 20. Distinguish "unknown contract" from "no events" in `/api/events`

**Context.** `GET /api/events?contractId=<unknown>` returns an empty page, which is ambiguous — the client cannot tell a typo from a quiet contract.

**Acceptance criteria**
- [ ] Return `404` when `contractId` is not indexed (and `200` with an empty page when it is).
- [ ] Unit test for both cases.

**Files:** `src/events/events.service.ts`, `src/events/events.controller.ts`
**Complexity:** Trivial

---

### 21. Graceful indexer pause/resume controls

**Context.** Maintenance (e.g. a migration) needs the indexer to stop cleanly without taking the whole API down.

**Acceptance criteria**
- [ ] `POST /api/admin/indexer/pause` and `/resume`, protected by an admin token.
- [ ] `pause` waits for the in-flight tick to finish before returning.
- [ ] Status surfaced on `/api/stats`.

**Files:** `src/indexer/indexer.service.ts`, `src/config/configuration.ts`
**Complexity:** Medium

---

### 22. Record and expose the registry entry source URL in the UI payload

**Context.** `sourceUrl` is stored but there is no structured link helper for the web app (e.g. GitHub vs. docs).

**Acceptance criteria**
- [ ] Normalise `sourceUrl` into a provider + owner/repo when it is a GitHub URL.
- [ ] Exposed on the contract detail response.
- [ ] Unit tests for GitHub, non-GitHub and empty URLs.

**Files:** `src/contracts/contracts.service.ts`
**Complexity:** Trivial

---

### 23. Add OpenTelemetry traces for a tick and a delivery

**Context.** Debugging a slow tick or a delivery storm is guesswork without traces.

**Acceptance criteria**
- [ ] A span per indexer tick (attributes: contractId, page, event count).
- [ ] A span per webhook delivery attempt (attributes: webhookId, status).
- [ ] `OTEL_EXPORTER_OTLP_ENDPOINT` env var; no-op when unset.

**Files:** `src/indexer/indexer.service.ts`, `src/webhooks/webhook-dispatcher.service.ts`, `src/main.ts`
**Complexity:** High

---

### 24. Seed a demo webhook subscriber for local development

**Context.** `pnpm seed` seeds contracts but nothing to receive webhooks, so the delivery log stays empty locally.

**Acceptance criteria**
- [ ] Seed an **inactive** demo webhook (so it never fires by accident) plus a matching example receiver snippet in the docs.
- [ ] Idempotent on re-run.
- [ ] Documented in the README quickstart as optional.

**Files:** `prisma/seed.ts`, `README.md`
**Complexity:** Trivial

---

### 25. Reconcile contracts that were deactivated in the registry

**Context.** `reconcileFromRegistry` only handles entries returned by `list`. If an entry is removed or set inactive, the local mirror can drift.

**Acceptance criteria**
- [ ] Contracts missing from the registry listing are marked `active=false` (not deleted).
- [ ] Only still-active contracts are polled.
- [ ] Unit test with a mocked registry returning a shortened list.

**Files:** `src/contracts/contracts.service.ts`, `src/indexer/indexer.service.ts`
**Complexity:** Medium
