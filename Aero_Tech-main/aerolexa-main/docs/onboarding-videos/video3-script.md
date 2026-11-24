# Video 3: GST Reconciliation Workflow

## Title: Mastering GST Reconciliation in Ledgerly

### Duration: 5:10
### Target Audience: CA firms, regular Ledgerly users

## Segment 1: Introduction (0:00-0:30)
- Welcome
- Why reconciliation matters for GST compliance
- What you'll learn: complete workflow from import to filing

## Segment 2: Tally Import (0:30-1:15)
- Preparing Tally XML export
- Using the Tally import adapter (scripts/import-tally.mts)
- Field mapping: Tally voucher types to Prisma models
- Duplicate detection and idempotent operations
- Demo: Importing 1-year Tally dataset (>95% mapping coverage)
- Reconciliation report generation

## Segment 3: Manual Invoice Management (1:15-2:00)
- Adding invoices manually via UI
- Editing and deleting invoices
- Bulk operations and filters
- Classification and postable status management
- Demo: Managing 20 manual invoices

## Segment 4: Reconciliation Engine Deep dive (2:00-3:15)
- How the auto-match algorithm works
- Rate feed integration and historical rates
- Manual override and approval workflow
- Exception handling: common mismatch types
- Confidence scoring for each match
- Demo: Full reconciliation of 100+ invoices with 95%+ match rate

## Segment 5: Advanced Features (3:15-4:15)
- Multi-currency conversion (if configured)
- Credit utilization tracking
- GST demand visualization
- Historical rate comparison and trend analysis
- Export options: CSV, PDF, JSON

## Segment 6: Best Practices & Summary (4:15-5:10)
- Reconciliation best practices for CA firms
- Maintaining data integrity
- When to use manual override vs auto-match
- Setting up rate feeds for production
- Preview of Video 4: DSC Sign-off Process

## Production Notes:
- Show real reconciliation dashboard with match rates
- Highlight the >95% mapping coverage claim
- Use actual Prisma model names in on-screen labels
- Emphasize idempotent import operations
- Include "TEST DATA" watermarks