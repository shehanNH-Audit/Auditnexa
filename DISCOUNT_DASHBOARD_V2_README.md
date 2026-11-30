# Discount Dashboard V2 — integration notes

The Discounts category now reads individual records from the Data sheet (DIS. DATE, TOTAL BILL, HOS BILL, DISCOUNT, BILL NO), aggregates them by discount date, and cross-checks against the three DASHBOARD pivot summaries. Patient names and bill numbers remain in the browser; only aggregated daily metrics are sent to Supabase after confirmation.

Upload is blocked when duplicate bill/date keys, invalid nonempty rows or reconciliation discrepancies are found. Check these issues in the preview and correct the workbook before importing. This strict gate is intentional; footer/grand-total rows should not be counted.

Existing imported metrics are NOT deleted or overwritten. If previous wrong imports exist, they remain in Supabase and must be reviewed separately before cleanup. The module does not yet offer transactional import rollback or all-report dynamic mappings. No database migration is needed for this frontend change.

Deploy only after testing npm ci, npm run build and a representative discount workbook. No production deployment was performed here.
