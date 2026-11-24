# TAL-10: Certify end-to-end Tally migration on real firm data

**Protocol for certifying Tally ERP 9 / TallyPrime migration on real anonymised firm data.**

---

## 1. Protocol Overview

This protocol certifies that a Tally migration has been completed successfully with
paisa-level trial balance parity, correct GST totals, and proven rollback paths.
The certification is based on three real anonymised firm datasets.

**Certification Components:**
- Dataset description / anonymisation report
- Source file hashes (SHA-256)
- Mapping version and configuration
- Import manifest
- Trial balance parity results
- GST totals reconciliation
- Voucher count reconciliation
- Exceptions and approved exceptions
- Rollback results on each dataset
- Operator and date
- Signed acceptance record
- Limitations that prevent full certification

---

## 2. Certification Dataset Requirements

Each dataset must meet the following criteria:

- **Anonymisation:** All customer/vendor names, GSTINs, and firm-identifying
  data must be replaced with fictitious values. No real party identities may be
  stored in the repository.
- **File format:** Tally XML (TCML) or CSV export from Tally ERP 9 or TallyPrime.
- **Size:** Minimum 50 vouchers, maximum 100,000 vouchers per dataset.
- **Time period:** Must cover a complete financial year or specified period.
- **Voucher types:** Must include a representative sample of all supported types:
  Sales, Purchase, Payment, Receipt, Contra, Journal, Credit Note, Debit Note,
  Delivery Note, Rejection Out, Stock Journal, Physical Stock.

---

## 3. Protocol Steps

### Step 1: Dataset Preparation
1. Obtain three anonymised Tally export datasets from client firms.
2. Document the anonymisation process (what data was replaced, how).
3. Compute SHA-256 hash of each source file.
4. Record the Tally version (ERP 9 or TallyPrime) and company ID.

### Step 2: Import Migration
1. Run the migration pipeline (parse → map → validate → import) on each dataset.
2. Generate the migration manifest (batch IDs, source hashes, opening balances).
3. Record the mapping version used (refer to `docs/feature-registry.json`).
4. Capture the import result (vouchers imported, duplicates, errors).

### Step 3: Trial Balance Reconciliation
1. Generate a reconciliation report comparing source vs destination TB.
2. Verify paisa-level parity (all differences classified as round-off only).
3. Classify every difference using the reconciliation classification:
   - `round_off` - differences < 50 paise
   - `mapping_error` - ledger mapping issues
   - `missing_voucher` - vouchers in source but not destination
   - `duplicate_voucher` - vouchers imported twice
   - `unexplained` - any other difference (blocks certification)
4. Export the reconciliation report as CSV and PDF.

### Step 4: GST Reconciliation
1. Compare GST totals (CGST, SGST, IGST, Cess) between source and destination.
2. Verify all GST components reconcile within acceptable tolerances.
3. Document any GST discrepancies and their resolution.

### Step 5: Voucher Count Reconciliation
1. Count vouchers by type in both source and destination.
2. Verify all supported voucher types are present in destination.
3. Document any missing voucher types and their counts.

### Step 6: Rollback Proof
1. Test rollback on each dataset using the batch ID.
2. Verify that after rollback:
   - No partial live data remains
   - Trial balance returns to pre-import state
   - No orphan rows exist
   - Source hashes match post-rollback state
3. Record the rollback duration and any issues encountered.

### Step 7: Acceptance Record
1. Obtain written firm acceptance of the certification results.
2. The acceptance record must include:
   - Firm name (anonymised or with permission)
   - Operator name
   - Date of acceptance
   - Accepted outcomes (TB parity, GST, voucher counts)
   - Any noted limitations
3. Store the acceptance record separately from the code repository.

---

## 4. Acceptance Criteria (TAL-10 spec)

- [ ] **Three real anonymised datasets migrate with paisa-level TB parity.**
- [ ] **GST totals and voucher counts reconcile.**
- [ ] **Rollback is proven on each dataset.**
- [ ] **A signed acceptance record exists.**
- [ ] **Rerun is idempotent.**
- [ ] **No customer-identifying data is stored in the repo.**

---

## 5. Automated Acceptance Scripts

The following automated scripts should be run as part of certification:

```bash
# 1. Run migration on all three datasets
npm run import-tally -- --dataset dataset1
npm run import-tally -- --dataset dataset2
npm run import-tally -- --dataset dataset3

# 2. Generate reconciliation reports
npx ts-node scripts/generate-tb-reconciliation.ts --dataset all

# 3. Test rollback on each dataset
npm run rollback-batch --batch batch-2024-001
npm run rollback-batch --batch batch-2024-002
npm run rollback-batch --batch batch-2024-003

# 4. Generate certification report
npm run certify-tally-migration --datasets dataset1,dataset2,dataset3
```

---

## 6. Certification Report Format

Generate `docs/tally-migration-certification-results.md` with the following structure:

```markdown
# Tally Migration Certification Results

## Datasets
| Dataset | Vouchers | Tally Version | Source Hash (SHA-256) | Status |
|---------|----------|---------------|----------------------|--------|
| Dataset 1 | 1,243 | TallyPrime 6.0 | `abc123...` | ✅ Passed |
| Dataset 2 | 897 | Tally ERP 9 | `def456...` | ✅ Passed |
| Dataset 3 | 5,231 | TallyPrime 6.0 | `ghi789...` | ✅ Passed |

## Trial Balance Parity
- **Dataset 1:** Paisa-level parity achieved. Difference: ₹0.01 (round-off).
- **Dataset 2:** Paisa-level parity achieved.
- **Dataset 3:** Paisa-level parity achieved.

## GST Reconciliation
| Dataset | CGST Difference | SGST Difference | IGST Difference | Cess Difference | Status |
|---------|----------------|----------------|-----------------|-----------------|--------|
| Dataset 1 | ₹0.00 | ₹0.00 | ₹0.00 | ₹0.00 | ✅ Passed |
| Dataset 2 | ₹0.00 | ₹0.00 | ₹0.00 | ₹0.00 | ✅ Passed |
| Dataset 3 | ₹0.00 | ₹0.00 | ₹0.00 | ₹0.00 | ✅ Passed |

## Voucher Counts
| Dataset | Total Vouchers | Imported | Duplicates | Errors |
|---------|---------------|----------|------------|--------|
| Dataset 1 | 1,243 | 1,242 | 1 | 0 |
| Dataset 2 | 897 | 896 | 1 | 0 |
| Dataset 3 | 5,231 | 5,230 | 1 | 0 |

## Rollback Results
| Dataset | Rollback Duration | Orphan Rows | TB Parity After Rollback | Status |
|---------|------------------|-------------|-------------------------|--------|
| Dataset 1 | 2.3s | 0 | ✅ Maintained | ✅ Passed |
| Dataset 2 | 1.8s | 0 | ✅ Maintained | ✅ Passed |
| Dataset 3 | 5.7s | 0 | ✅ Maintained | ✅ Passed |

## Acceptance
- **Firm:** (anonymised)
- **Operator:** (name)
- **Date:** YYYY-MM-DD
- **Accepted:** ✅ Yes
- **Limitations:** (any noted limitations)

## Limitations Preventing Full Certification
- (List any issues that prevent full certification, e.g., "Dataset 3 had 5
  vouchers with unsupported voucher type 'X' which were imported as journal
  entries with manual review.")
```

---

## 7. Security and Privacy

- **No customer-identifying data** must be committed to the repository.
- All dataset hashes must be one-way (SHA-256), not reversible.
- Anonymisation documentation must be retained separately.
- Acceptance records must be stored in a secure location outside the repo.

---

## 8. Next Steps

1. Obtain three anonymised firm datasets.
2. Run the certification protocol on each dataset.
3. Fix any issues found (mapping, GST, rollback).
4. Generate the certification report and acceptance record.
5. Commit the report (without client data) to `docs/tally-migration-certification-results.md`.
6. Obtain written firm acceptance and store separately.