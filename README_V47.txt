V47 — SOURCE VERIFICATION REGISTER (APPROVAL-GATED)

Replace existing GitHub file:
  src/components/RiskMonitoringKpiOverview.tsx
with the identically named file inside this ZIP.

IMPORTANT: Permanent sign-off storage requires V47_PENDING_APPROVAL.sql.
This SQL has NOT been run. Do not run it until you have approved the database change and checked it with your database administrator. The app shows a clear 'Not enabled' message until then.

Features:
- Uses existing seven KPI totals and reporting month filter.
- Records source total, dashboard total, variance, evidence, reviewer and timestamp.
- Allows permanent sign-off only when matched, signed in, and permitted by existing admin RLS.
- Records bind to import ID, metric and reporting-period selection.
- Saved records are append-only. Existing V46 session CSV export remains available.
- New imports require fresh verification; no automatic carry-forward.

NOTES:
- User previously confirmed all seven figures agree with Excel. This is not itself a database sign-off.
- Existing audit records and KPI metric data are not modified.
- TypeScript transpilation passed; full app build unavailable because dependencies were not installed in the supplied project snapshot.
- No GitHub deployment or Supabase schema mutation was performed.
