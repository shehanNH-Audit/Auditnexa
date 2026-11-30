V50 CORPORATE POWERPOINT — PERIOD OPTIONS

Upload/replace only these three files in the existing V49 deployment:
- src/components/ExecutivePowerPointExportV48.tsx
- src/components/NightAuditorPowerPointExportV49.tsx
- src/components/nightPptSlidesV49.ts

No database changes, no new dependencies. Keep existing V47/V49 routes, writer and dashboards.

Executive options:
1. All saved periods (latest import per category): totals from the complete latest saved import; only exact "all" verification sign-offs count.
2. Monthly: choose available month; exact monthly sign-offs only.
3. Custom date range: inclusive start/end; sign-offs marked not verified for this arbitrary range (the existing register supports all/month only).

Night Auditor options:
1. All saved periods: latest snapshot per register.
2. Monthly: latest snapshot per register saved during chosen month.
3. Custom date range: latest snapshot per register saved in selected inclusive dates.
NOTE: Night Auditor filtering is based on snapshot saved timestamp, not original Excel transaction dates. PPT labels this distinction.

Audit program progress remains current as of export date. Latest saved import does not mean all historical imports combined. No database writes.

Commit: V50: Add all-period, monthly and custom period PowerPoint exports
