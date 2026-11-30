# Cancellation Analysis V7 — focused update

## Fix
- Recognizes `Detailed Cancellation Data` and its header row (normally Excel row 6), including leading non-breaking spaces.
- Recognizes both `CANCELLED AMOUNT` (2025) and `CANCELLED AMOUNT2` (2026).
- Calculates cancellation amount, record count, unique invoice count, high-value transactions, monthly trend, department and cashier breakdown directly from the detailed source.
- Save Cancellation Dashboard stores aggregated figures in the existing `ca_saved_dashboards` table and makes it selectable in the saved dashboard dropdown.
- No new SQL migration; no historical data removed. No patient or invoice identifiers stored in Supabase.

## Install
Upload the contents of this ZIP to the root of the existing GitHub repository, keeping directory structure. Verify Cloudflare deployment succeeds. In Risk Monitoring > Operational Explorer, upload `CANCELLATION ANALYSIS REPORT - 2026(1).xlsx` or the 2025 report. Confirm `Detailed Cancellation Data` selected, header row 6, inspect calculated values, and save. Refresh and select it from the Saved Dashboard dropdown.

## Limitations
This is a report-specific first fix. Saved dropdown uses the existing generic breakdown layout (department). It does not yet save cashier drilldown or transaction-level audit trails. Validate workbook dashboard reconciliation before relying on KPIs. Cancellation rate cannot be calculated from cancellations alone without all-bills denominator. `>= LKR 100,000` is a provisional display filter, not a formally approved risk threshold.

## Testing
ZIP verified. Full npm build not executed in this environment. Do not treat as production-tested until Cloudflare build and workbook reconciliation pass.
