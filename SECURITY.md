# Security Policy

## Supported versions

SorobanScope API is pre-1.0. Security fixes are applied to the `main` branch.

| Version | Supported |
| --- | --- |
| `main` | :white_check_mark: |
| `0.1.x` | :white_check_mark: |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report privately via GitHub's [Security Advisories](https://github.com/sorobanscope/sorobanscope-api/security/advisories/new) or email the maintainers. Include:

- a description of the issue and its impact,
- steps to reproduce (a failing test is ideal),
- the affected endpoint / module,
- any suggested fix.

We aim to acknowledge reports within 72 hours and to publish a fix or mitigation as quickly as possible. We will credit reporters unless you ask to stay anonymous.

## Scope

In scope:

- SEP-10 challenge/verify flow and JWT issuance (`src/auth`).
- Webhook signature generation and delivery (`src/webhooks`).
- The query API (authorization, input validation, injection).
- Indexer correctness and cursor handling (`src/indexer`).

Out of scope:

- The [contracts](https://github.com/sorobanscope/sorobanscope-contracts) and [web](https://github.com/sorobanscope/sorobanscope-web) repositories — report those in their own repos.
- Findings that require a compromised deployment (e.g. a leaked `JWT_SECRET` or `DATABASE_URL`).
- Missing rate limiting in a default local dev deployment.

## Hardening notes for operators

- **Set a strong `JWT_SECRET`.** It signs session tokens *and* deterministically derives the SEP-10 server signing key. Rotating it invalidates sessions and outstanding challenges.
- **Serve over TLS.** SEP-10 challenges are only meaningful over HTTPS; set `HOME_DOMAIN` to the public host.
- Treat webhook signing secrets as credentials: they are returned once on creation and stored hashed-at-rest only if you encrypt the column — by default they are stored as-is, so protect the database.
- Restrict CORS with `CORS_ORIGINS`.

## Known limitations

- Webhook delivery is at-least-once; subscribers must be idempotent (deliveries are keyed by `(webhookId, eventId)`).
- The indexer assumes no ledger reorgs beyond the RPC retention window; events older than the window cannot be backfilled.
