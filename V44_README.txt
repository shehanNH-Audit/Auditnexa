V44 — Saved Import Validation & Executive KPI Reconciliation

Replace src/components/RiskMonitoringKpiOverview.tsx with RiskMonitoringKpiOverview_V44.tsx (rename to RiskMonitoringKpiOverview.tsx).

Changes:
- Retains V43 cross-checks and Car Park dimension=All correction.
- Selects latest [CP:settlement] import instead of latest arbitrary Car Park report.
- Validates saved metric count against ca_imports.row_count, missing/non-numeric KPI values, missing reporting dates and repeated metric/date/dimension keys.
- Shows optional detailed import integrity panel with filenames and import timestamps.
- Flags mismatches without changing or deleting any saved data.

LIMITATIONS: This is post-import validation of saved summary metrics, not validation of the original Excel transactions at upload time. No source Excel or independent control totals are stored for all categories. Potential duplicate keys require review; they are not automatically deleted.

Testing: Run npm ci && npm run build in GitHub CI; verify seven KPI cards, especially car park LKR 8,492,200 for the known settlement import. No production deployment was performed here.
