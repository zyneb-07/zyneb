# Secret rotation (OPS-08)

Secrets live in the secret manager and reach pods as environment variables or
mounted files. Nothing is committed, templated into `values.yaml`, or printed by
a script. `pnpm secrets:validate` verifies format and consistency using names
only.

## Rotation procedure

1. **Create the new version** in the secret manager (do not delete the old one).
2. **Sync** it (External Secrets refresh, or update the Kubernetes Secret).
3. **Roll the workloads** so the new value is read:
   ```bash
   kubectl -n <namespace> rollout restart deploy/<release>-ledgerly
   kubectl -n <namespace> rollout restart deploy/<release>-ledgerly-worker
   ```
4. **Validate**:
   ```bash
   pnpm secrets:validate
   pnpm preflight:prod
   ```
5. **Revoke the old version** at the provider after the new one is confirmed.

## Per-secret notes

| Secret                   | Rotation impact                                 | Verification                              |
| ------------------------ | ----------------------------------------------- | ----------------------------------------- |
| `AUTH_SECRET`            | Existing sessions are invalidated               | Sign in again; `/api/health` ok           |
| `DATABASE_URL` password  | Brief connection churn                          | Health DB round-trip; worker heartbeat    |
| `S3_*` keys              | Uploads/reads use cache briefly                 | Preflight storage round-trip              |
| `SMTP_PASS`              | Mail queued in outbox                           | Send a test; outbox failed count stays 0  |
| `RAZORPAY_*`             | Webhook signatures verified with the new secret | Test webhook + checkout                   |
| `FILING_SIGNING_*` / DSC | Signed filings fail closed until valid          | `filing:conformance`; preflight DSC check |

## File permissions

TLS keys, CA bundles and any mounted credential must be `0600` (or `0400`) and
owned by the runtime UID (1001). `pnpm secrets:validate` warns when
`NODE_EXTRA_CA_CERTS`, `TLS_KEY_FILE` or `TLS_CERT_FILE` is group/world readable.

## If a secret leaks

1. Revoke it at the provider immediately.
2. Rotate and roll (above).
3. Disable the dependent feature with a flag if rotation is slow (payments:
   remove `RAZORPAY_KEY_ID`; filing: set `FILING_GATEWAY=simulation`).
4. Preserve audit evidence and open an incident; never paste the value into a
   ticket or chat.
