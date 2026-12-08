# Contributing to SorobanScope API

Thanks for helping build reusable Soroban infrastructure. This doc covers setup, conventions and the review process.

## Setup

```bash
git clone https://github.com/sorobanscope/sorobanscope-api
cd sorobanscope-api
pnpm install
docker compose up -d postgres
cp .env.example .env
pnpm prisma:migrate
pnpm seed
pnpm start:dev
```

Requires **Node 20+** and **pnpm**. The indexer talks to a Soroban RPC endpoint (testnet by default); no faucet or funded key is needed to read events.

## Useful commands

| Command | What it does |
| --- | --- |
| `pnpm start:dev` | Run the API + indexer in watch mode |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest unit tests (no database required) |
| `pnpm test:integration` | Integration tests against dockerized Postgres |
| `pnpm build` | `nest build` |
| `pnpm prisma:migrate` | Create/apply a dev migration |
| `pnpm seed` | Seed the example testnet contracts |
| `pnpm --filter @sorobanscope/client build` | Build the `@sorobanscope/client` SDK |

## Branching

- Fork the repo and branch from `main`.
- Use a descriptive branch name: `feat/webhook-retries`, `fix/cursor-resume`, `docs/quickstart`.

## Commit messages (Conventional Commits)

```
<type>(<scope>): <short summary>

[optional body]
[optional footer: Closes #123]
```

Allowed types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`, `revert`.

Examples:

- `feat(indexer): resume cursors after restart`
- `fix(decoder): handle contracts without a spec`
- `test(webhooks): cover signature verification`

## Claiming an issue

1. Browse [`ISSUES.md`](./ISSUES.md) for scoped work.
2. Comment on the issue to claim it and get it assigned.
3. Keep the issue updated if scope changes.

## Pull request checklist

- [ ] Linked to an issue with `Closes #N`.
- [ ] `pnpm lint` passes.
- [ ] `pnpm typecheck` passes.
- [ ] `pnpm test` passes.
- [ ] `pnpm build` passes.
- [ ] New behaviour is covered by tests (happy path, error paths, boundaries).
- [ ] Indexer changes are idempotent and restart-safe (cursor advanced correctly).
- [ ] New endpoints are documented with `@nestjs/swagger` decorators.
- [ ] `client/` types updated when the API surface changes.
- [ ] No secrets committed; new env vars added to `.env.example` and `configuration.ts`.

## Code guidelines

- **Strict TypeScript.** No `any` in new code (the ESLint rule is relaxed for interop, not for convenience).
- **Validate at the boundaries.** Request input goes through `class-validator` DTOs; environment input goes through the zod schema in [`src/config/configuration.ts`](./src/config/configuration.ts).
- **Idempotency.** Event upserts key on the RPC event id; advancing a cursor and writing events must stay consistent so a crash cannot lose or duplicate work.
- **No blocking I/O in the tick.** Webhook delivery is fire-and-forget; a slow subscriber must never stall ingestion.
- **Decode with the spec, degrade gracefully.** Always keep the generic `ScVal → JSON` fallback working.
- **Tests use mocks, not the network.** Unit tests never hit Stellar RPC or Postgres; integration tests use the compose database.

## Code of conduct

By participating you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md).
