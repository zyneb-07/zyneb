---
owner: platform-architecture
lastReviewed: 2026-12-23
status: current
evidence: docs/architecture/
---

# Architecture Docs Index

Start here for how the app is structured and how work moves through it.

| Document | What it answers |
|---|---|
| [control-flow.md](./control-flow.md) | How a request, document job, filing, OCR, nudge, billing action, and scheduler tick flow through the app. |
| [app-structure.md](./app-structure.md) | Folder layout, layer rules, dependency direction, and where new code goes. |
| [overview.md](./overview.md) | C4 context/container view and module ownership. |
| [production-reference.md](./production-reference.md) | Production topology and operating notes. |
| [import-graph.md](./import-graph.md) | Generated module fan-in/fan-out graph (`docs/architecture/import-graph.json`). |
| [ownership.json](./ownership.json) | Module ownership map used by the architecture scanner. |

## Quick rules

1. Route files stay thin: auth, validation, feature gate, call service, return
   `ok()` / `toErrorResponse()`.
2. Business logic lives in `lib/server/` or `lib/engine/`.
3. Tenant data goes through `withTenantDb()`; missing tenant scope fails closed.
4. Env access goes through `serverEnv()`; new env vars go in `.env.example`.
5. External integrations stay env-gated and label mock or simulated output
   honestly.
6. Update these docs when a flow or folder rule changes.

See also [../ARCHITECTURE.md](../ARCHITECTURE.md) for the older high-level
overview and [../section-9-gaps.md](../section-9-gaps.md) for built features and
open external-account limits.
