---
owner: data-platform
lastReviewed: 2026-11-23
status: current
evidence: qa-report/governance/prisma-lint.json
---

# Prisma schema standard (GOV-04)

This standard governs `prisma/schema.prisma` (151 models). It is enforced by
`node scripts/prisma-lint.mjs`, which runs on every PR in the governance
workflow. Existing violations are baselined; **new** violations fail.

## Rules

| Area | Rule | Enforcement |
|---|---|---|
| Naming | Models `PascalCase` and singular; fields `camelCase`; relations named for the domain concept | `model-naming`, `field-naming` |
| Identity | Every model has `id String @id @default(cuid())` (or an explicit `@@id` for join tables) | `missing-id` |
| Money | Store integer **minor units** (`Int`) or `Decimal`; never `Float`; never an unconstrained `String` | `money-float` (critical), `money-string` |
| Tenant keys | Tenant-owned models carry `organizationId` and/or `engagementId`; they are non-null and indexed (directly or in a composite `@@index`) | `tenant-key-unindexed` (high), `tenant-key-nullable` |
| Foreign keys | Every `*Id` scalar has an index or unique constraint that supports the relation lookup | `fk-unindexed` |
| Timestamps | `createdAt DateTime @default(now())`; mutable rows add `updatedAt DateTime @updatedAt` | review |
| Soft delete | Use `deletedAt DateTime?` plus a partial index or an explicit archive table; never reuse `status` strings for deletion | review |
| Enums | Closed sets (status, role, plan, provider) use Prisma enums, not free strings | review |
| Cascades | Set `onDelete` explicitly on every relation; `Cascade` only for owned child rows | review |
| Migrations | Schema changes ship with a migration under `prisma/migrations/` and a parity check for SQLite | `db:migrate:locked`, `gov:dialect` |

## Money fix applied

Two monetary columns were stored as `Float`; both are now integer minor units:

| Model | Before | After |
|---|---|---|
| `AssistantRun` | `costUsd Float?` | `costMicroUsd Int?` (millionths of a USD) |
| `Plugin` | `priceAmount Float?` | `priceAmount Int?` (whole currency units) |

The change ships with `prisma/migrations/20261123130000_integer_money_units/migration.sql`.
`money-float` is now **0** in the lint report.

## Current baseline (2026-11-23)

`node scripts/prisma-lint.mjs` reports **236** violations across 151 models,
all baselined with owner `data-platform` and target `2027-03-31`:

| Rule | Count | Meaning |
|---|---|---|
| `fk-unindexed` | 171 | Foreign-key scalars without a supporting index |
| `tenant-key-nullable` | 30 | Tenant key declared optional |
| `tenant-key-unindexed` | 21 | Tenant key without an index |
| `money-string` | 13 | Money-shaped field stored as `String` |
| `field-naming` | 1 | Field not camelCase |
| `money-float` | 0 | ✅ fixed |

The baseline lives in `docs/engineering/prisma-lint-baseline.json`. Lowering a
count is always allowed; raising one requires a reviewed PR that explains why
and adds an owner/target. Do not rename models wholesale to satisfy the linter.

## Model ownership

| Model group | Owner | Tenant key |
|---|---|---|
| Workspaces, Users, Sessions | identity | `workspaceId` |
| Organizations, Engagements, Books | tenancy | `organizationId` / `engagementId` |
| Invoices, GstEntities, GstReturns | gst-compliance | `organizationId` + `engagementId` |
| DSC certificates, sign-off rows | dsc-operations | `engagementId` |
| Engagements change log, ErrorReport | compliance | `engagementId` |
| Subscriptions, UsageMetric, SubscriptionTransition, WebhookEvent | billing | `workspaceId` / `organizationId` |
| Plugins, PluginInstallations, MarketplacePlugin | plugin-platform | `tenantId` |
| AssistantRun, AssistantToolCall | ai-platform | `workspaceId` |
| Connector credentials, sync runs | connectors | `organizationId` |

Unowned models are listed by `node scripts/prisma-lint.mjs` as violations
without an owner; the CI gate fails on any critical violation missing
`owner`/`target`.

## Review checklist

- [ ] `pnpm exec prisma validate` passes.
- [ ] `pnpm gov:prisma` shows no new violation ids.
- [ ] Money fields use `Int` minor units or `Decimal`.
- [ ] New tenant models have non-null tenant keys and matching indexes.
- [ ] New `*Id` relations have an index in the same PR.
- [ ] Migration is committed and `pnpm db:migrate:dry` is a no-op after apply.
