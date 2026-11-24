# Video 5: Tally Import & Migration

## Title: Migrating from Tally to Ledgerly - Import & Reconciliation

### Duration: 5:30
### Target Audience: Tally users, CA firms advising migration

## Segment 1: Introduction (0:00-0:30)
- Welcome
- Why firms migrate from Tally to double-entry precision
- What Ledgerly offers: DSC integration, auto-reconciliation, 1/10th pricing

## Segment 2: Tally Export Preparation (0:30-1:15)
- How to export from Tally ERP 9: Gateway of Tally → Export Data → XML
- Selecting date range (recommended: 1-year trial period)
- Ensuring complete voucher types: Journal, Payment, Receipt, Contra, Sales, Purchase
- Verifying XML integrity before import
- Demo: Preparing SampleTestFirm LLP Tally export

## Segment 3: Using the Tally Import Adapter (1:15-2:30)
- Running the import script: `npx tsx scripts/import-tally.mts`
- Supported voucher types: Journal, Payment, Receipt, Contra, Sales, Purchase, Credit Note, Debit Note
- Field mapping: Tally account heads → Prisma models
- Duplicate detection algorithm: preventing duplicate imports
- Idempotent operations: re-running safe, no data corruption
- Reconciliation report: source vs destination comparison
- Demo: Importing 1-year Tally dataset with >95% mapping coverage

## Segment 4: Reconciliation & Validation (2:30-3:30)
- Generating the reconciliation report
- Matching Tally ledger balances vs Prisma trial balance
- Identifying unmapped vouchers for manual review
- Currency conversion (if applicable)
- Confidence scoring for each mapped record
- Demo: Comparing source Tally data vs destination Ledgerly data

## Segment 5: Post-Import Workflow (3:30-4:15)
- Verifying imported data in the dashboard
- Running first GST reconciliation after import
- Setting up recurring imports (monthly/quarterly)
- Rollback/recovery strategy if needed
- Tally to Ledgerly data parity verification
- Demo: Running GST reconciliation on imported data

## Segment 6: Migration Complete - Next Steps (4:15-5:30)
- Comparing Tally vs Ledgerly: feature matrix
- Payroll v1 integration after migration
- DSC sign-off for migrated records
- Pricing transition: from Tally ₹10k-50k/mo to Ledgerly ₹2k-10k/mo
- CA firm advisory: when to migrate and how
- Summary: 1-year import in <30 minutes, 95%+ record mapping

## Production Notes:
- Show the scripts/import-tally.mts code structure on screen
- Highlight the >95% record mapping coverage claim
- Emphasize idempotent operations (safe to re-run)
- Show reconciliation report comparison UI
- Include "TEST DATA" watermarks on all sample firm data