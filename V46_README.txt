V46 - Executive Risk Pulse

Replace src/components/RiskMonitoringKpiOverview.tsx with the included TSX file.

New: Reporting month selector (all periods or YYYY-MM); figures are calculated from the latest import for each category and only dated records matching the month. Occupancy legacy dates are recovered from dimension metadata.

New: Source reconciliation worksheet. Enter independent source total, reviewer, evidence reference, and optional notes. The worksheet compares the filtered dashboard total and records a session-only review; export CSV before refreshing or leaving. No Supabase table or write is used; this is NOT a permanent audit approval.

New: Technical notes are collapsed by default.

Existing: V45 date handling, V44 import validation, V43 breakdown cross-checks, V42 Car Park All-only settlement logic.

Important: A common reporting month does not imply the latest import for every category covers that month. Blank cards mean the latest saved import has no dated records for the selected month. Historical import switching and persistent approvals are not implemented.

Test: Select March 2026 and confirm KPI amounts, compare All vs month totals, test reviewer worksheet and CSV export, then test on Cloudflare. TypeScript JSX syntax was transpiled locally; full npm build was not run because node_modules are unavailable.
