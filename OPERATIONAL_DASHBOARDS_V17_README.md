# Operational Dashboard Explorer V17

This update adds a dedicated report selector for seven Excel reports:
- Doctor Channeling Payments
- Inpatient Billing Discounts
- Cashier Audit & Variance Monitoring
- Hospital Gate Pass Tracking
- Hospital Medical Package Analysis
- Meal Request Analysis
- Monthly Cashier Cancellation Analysis

Each report has its own Excel Data-sheet selection, source-column matching, KPI cards, dimensional breakdowns, interactive filter and Save / View Saved Dashboard workflow. It stores grouped measures, not raw transactions. Night Auditor is reserved for a separate future tab.

## Database requirement
The V16 project already contains `supabase/migrations/20261105110000_saved_operational_dashboards.sql`. If the application reports `public.ca_saved_dashboards` missing, run this migration in Supabase SQL Editor after reviewing it. This is additive; it does not delete existing data. Its RLS policies permit admin-only reads and writes. Do not deploy this SQL without approval.

## Validation and limitations
The report templates were built using the supplied screenshots and sampled Excel source headers. Verify each import's source fields, totals and groupings against the workbook's own summary before using for audit conclusions. Date and payment fields in different exports may need a further mapping adjustment. This update was not live-tested or deployed. It has not been fully build-tested because dependency installation did not complete in this environment.

## Installation
Unzip and commit source files to existing GitHub repo. Deploy via the existing Cloudflare workflow only after testing in preview. No Supabase database changes were executed by this package.
