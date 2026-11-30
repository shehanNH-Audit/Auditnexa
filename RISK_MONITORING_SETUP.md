# Risk Monitoring integration

This is the original V4 application with an added `/risk-monitoring` route, navigation entry and Continuous Audit module. Existing Routine Work files and audit data are preserved.

## Before deploying
1. Review `supabase/migrations/20261105090000_continuous_audit_monitoring.sql` and apply it to the correct Supabase project via your controlled migration process. It is additive and creates four tables with admin-only RLS; it has NOT been applied.
2. Run `npm install` to install `xlsx` and synchronize the package lock, then `npm run build`.
3. Test authentication, admin-only visibility, company selection, Excel upload, metrics, thresholds and exception status in a non-production environment.
4. Obtain approval before production deployment.

## Limitations
- Excel extraction currently recognizes date-and-amount summary columns on `DASHBOARD` and a narrow occupancy layout. Other workbook layouts will display a clear no-compatible-data message rather than fabricate metrics.
- Uploaded source workbooks are parsed locally in the browser; only recognized summary metric rows are saved. No raw patient, cashier or vehicle records are intentionally uploaded.
- Thresholds require manual review and `Log exceptions` action. A flagged value is not a confirmed audit finding.
- Access is restricted to administrators by the database policies.
- Duplicate exact files are blocked. Failed partial imports require administrator investigation before retry.
