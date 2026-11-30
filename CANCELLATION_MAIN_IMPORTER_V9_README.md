# V9 — Billing cancellations main importer fix
This patch changes src/components/ContinuousAuditMonitoring.tsx (the main Monitoring area uploader that displayed 'No compatible data found'), not only the Operational Dashboard Explorer.
It finds the Detailed Cancellation Data worksheet and scans the first 35 rows for headers. Supports CANCELLED AMOUNT2, CANCELLED AMOUNT, CANCELLED DATE, TXN DATE, and data-only workbooks.
Calculates per-day cancelled value and transaction counts, previews before saving, and persists only daily aggregate metrics to existing ca_imports/ca_metrics. Import hash has a new cancellation-v9 prefix so earlier failed or old-format imports do not block the corrected parser. No database migration required.
Test by uploading CANCELLATION ANALYSIS REPORT - 2026(2).xlsx under Monitoring area > Billing cancellations, verifying preview, confirming save, and refreshing.
No production deployment performed. Build not verified due to dependency install timeout.
