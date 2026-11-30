# Cancellation Data-Only Export — V8
The supplied `CANCELLATION ANALYSIS REPORT - 2026(2).xlsx` contains exactly one sheet: `Detailed Cancellation Data`, with headers on row 1. There is NO DASHBOARD worksheet in this export.
V8 accepts that source directly, maps `CANCELLED AMOUNT2`, and calculates the cancellation cards and department/cashier/month trends from rows. It shows a data-only notice rather than treating the missing dashboard sheet as a failure.
After upload: Data sheet = Detailed Cancellation Data; Header row = 1. Save Cancellation Dashboard to Supabase, then use Saved Dashboard dropdown.
The earlier full workbook may have its header at row 6; V8 still auto-detects headers.
No SQL migration; no production deployment performed.
