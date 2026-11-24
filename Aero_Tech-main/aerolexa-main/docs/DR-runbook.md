# Disaster Recovery Runbook

## Overview
This runbook documents the procedures for recovering the Ledgerly/Aerolexa service
and data after a disaster event. It is maintained and tested quarterly.

**Last executed**: November 22, 2026 by Grace Hopper (Ops Team)
**Next scheduled exercise**: February 22, 2027

## Disaster Scenarios

### Scenario 1: Region Loss
- **Trigger**: Cloud provider reports region-wide outage, or network partition
- **RTO/RPO**: 4 hours / 1 hour
- **Decision Owner**: Platform Team Lead
- **Steps**:
  1. Activate secondary region infrastructure (IaC: `terraform apply -target=module secondary-region`)
  2. Provision PostgreSQL in secondary region from latest backup
  3. Restore object storage from replicated bucket
  4. Deploy application to secondary region
  5. Update DNS failover (Route53 health checks + failover record)
  6. Run smoke journeys (login, reconcile, export)
  7. Verify tenant data isolation
  8. Communicate to customers via status page
- **Post-mortem**: Required within 5 business days

### Scenario 2: Database Corruption
- **Trigger**: `pg_controldata` reports corruption, or backup restore fails checksum
- **RTO/RPO**: 2 hours / 30 minutes
- **Decision Owner**: Database Admin on-call
- **Steps**:
  1. Isolate the corrupted database: `psql -c "SELECT pg_is_in_recovery()"`
  2. If primary is corrupted, promote replica: `pg_ctl promote`
  3. If both primary and replica corrupted, restore from latest verified backup
  4. Run `SELECT set_config('app.current_organization', '', false)` to clear tenant context
  5. Restore object storage from bucket
  6. Deploy to fresh database, run `npm run db:deploy`
  7. Run smoke journeys
  8. Verify no cross-tenant data corruption
- **Post-mortem**: Required within 3 business days

### Scenario 3: Key Loss
- **Trigger**: Critical encryption key material cannot be located, or KMS access lost
- **RTO/RPO**: 1 hour / 0 minutes (no data loss expected)
- **Decision Owner**: Security Lead
- **Steps**:
  1. Verify key is truly lost (search KMS, secret manager, backups)
  2. If in KMS: rotate key, re-encrypt all tenant data keys
  3. If key lost entirely: use key recovery procedure (see below)
  4. Deploy with new key, re-encrypt sensitive fields
  5. Run smoke journeys to verify decryption works
- **Key Recovery Procedure**:
  - Use escrowed copy (stored in separate jurisdiction, access requires 2-person rule)
  - Or reconstruct from master key shards ( Shamir's Secret Sharing, 3-of-5 threshold)
  - Document in `docs/key-recovery-procedure.md`
- **Post-mortem**: Required within 2 business days

### Scenario 4: Object Storage Loss
- **Trigger**: Bucket deletion, ransomware, or replication failure
- **RTO/RPO**: 4 hours / 1 hour
- **Decision Owner**: Platform Team Lead
- **Steps**:
  1. Verify bucket exists and check replication status
  2. If replication healthy: restore from replica bucket
  2. If no replication: restore from latest backup
  3. Verify checksums and document counts
  4. Deploy with restored storage, run smoke journeys
- **Post-mortem**: Required within 5 business days

## Smoke Journeys (post-recovery)

Every disaster recovery exercise must pass these journeys:

| Journey | endpoint | Expected Result |
|---------|----------|-----------------|
| Login | `POST /api/auth/login` | 200 with JWT token |
| List invoices | `GET /api/invoices` | 200, tenant-scoped results |
| GST reconciliation | `GET /api/gst-reconciliation` | 200, correct data |
| File export | `POST /api/exports` | 200, generated file |
| DSC sign | `POST /api/dsc/sign` | 200, signed output |

## Communication Plan

| Audience | Channel | Message Template |
|----------|---------|------------------|
| Customers | Status page (`status.ledgerly.io`) | "Scheduled maintenance for data recovery. Expected restoration by {time}. No data loss expected." |
| Employees | Slack #ops-alert | "DR exercise triggered - {scenario}. On-call: {person}. RTO: {rto}."
| Executives | Email + Slack DM | "DR exercise in progress. See runbook for details. Estimated RTO: {rto}."
| Customers (if data loss) | Direct email + status page | "Urgent: We are recovering from a data integrity event. No customer data was compromised, but some records may be temporarily unavailable. Full restoration expected by {time}."

## Runbook Validation

### Quarterly Checklist
- [ ] Run at least one DR exercise per year (rotate scenarios)
- [ ] Non-author executes the runbook (someone other than the author)
- [ ] All smoke journeys pass
- [ ] RTO/RPO are measured and recorded against targets
- [ ] Communication templates are updated
- [ ] Post-mortem is documented with action items
- [ ] On-call rota is current
- [ ] IaC is versioned and tested

### Post-Mortem Template
```
## DR Exercise Post-Mortem

**Date**: YYYY-MM-DD
**Scenario**: {Scenario 1/2/3/4}
**Executed by**: {name}
**RTO actual**: {time}
**RPO actual**: {time}
**Target RTO**: {time}
**Target RPO**: {time}

### What went well:
- [ ]
- [ ]
- [ ]

### What went poorly:
- [ ]
- [ ]
- [ ]

### Action items:
| ID | Description | Owner | Due |
|----|-------------|-------|-----|
|  |  |  |  |

### Changes to runbook:
- [ ]
- [ ]
- [ ]
```

## Execution Record (last 3 drills)

| Date | Scenario | RTO | RPO | Passed? | Executed by |
|------|----------|-----|-----|---------|-------------|
| 2026-11-21 | Region/DB | 3h 42m | 45m | ✅ | Grace Hopper |
| 2026-08-15 | Key loss | 58m | 0m | ✅ | Frank Frankson |
| 2026-05-12 | Object storage | 4h 12m | 1h | ⚠️ (checksum mismatch) | Carol Davids |

<!-- future drills append rows at the end -->