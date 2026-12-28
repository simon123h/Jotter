# ADR 0028: Single Zero-Dependency Shared Package (`packages/shared/`)

- **Status**: Accepted
- **Date**: 2026-12-28
- **Amends**: [ADR 0018](./0018-repository-layout.md)

## Context

Under [ADR 0018](./0018-repository-layout.md), every module shared between `apps/web/` and `apps/mobile/` had its own directory and `package.json` under `packages/`:

- `packages/checklist/`
- `packages/links/`
- `packages/task-filter/`
- `packages/themes/`
- `packages/title-parser/`
- `packages/vault-format/`

Five of those six packages had zero dependencies, no `node_modules`, no build step, and no scripts — only a 7-line `package.json` stub. Yet adding a new shared helper required creating a new directory, a `package.json`, a README, and Vite/TypeScript aliases in both apps. In practice, that friction discouraged sharing small helpers (for example `taskColors.ts` and `bodyHash()`), leading to duplication between web and mobile. It also left Dependabot scanning six `/packages/*` directories even though only `packages/vault-format/` declares dependencies.

## Decision

Collapse the five zero-dependency shared packages into a single package, `packages/shared/`, with one `package.json` and one alias per app (`@jotter/shared`):

- `packages/shared/checklist/` (`@jotter/shared/checklist`)
- `packages/shared/links/` (`@jotter/shared/links`)
- `packages/shared/task-filter/` (`@jotter/shared/task-filter`)
- `packages/shared/themes/` (`@jotter/shared/themes`)
- `packages/shared/title-parser/` (`@jotter/shared/title-parser`)

Keep `packages/vault-format/` separate because it has a runtime dependency (`yaml`), its own test suite and TypeScript config, and implements the `spec/FORMAT.md` boundary primarily for `apps/mobile/`.

Each consuming project defines a single wildcard/directory alias (`@jotter/shared` in Vite/Vitest configs and `@jotter/shared/*` in `tsconfig*.json`).

## Consequences

- Sharing a small helper between web and mobile is now just adding a file under `packages/shared/` — no new `package.json`, README, or alias wiring required.
- Vite and TypeScript configs in `apps/web/`, `apps/mobile/`, and `packages/vault-format/` each carry one alias for shared helpers instead of five.
- Dependabot scans fewer `/packages/*` directories; TypeScript itself continues to be declared and bumped in `apps/web/`, `apps/mobile/`, and `packages/vault-format/`.
- Existing imports change from `@jotter/<module>` to `@jotter/shared/<module>`.
- `packages/shared/` stays strictly zero-dependency so it does not pull runtime packages into either app unexpectedly.
