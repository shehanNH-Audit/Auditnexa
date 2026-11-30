# Cashier Collections V11
Focused fix for the main Continuous Audit & Risk Monitoring > Cashier collections importer.
Source verified: CASHIER COLLECTION DASHBOARD - 2026(2).xlsx, sheet `Data`, header row 5 (B:E): LOCATION, CASHIER ID, SUMMARY PRINTED DATE, COLLECTION. The report has no separate dashboard sheet.
V11 reads rows below header, parses Excel serial dates, calculates daily and monthly collection totals, cashier-wise and location-wise totals, counts and previews; saves aggregate metrics to ca_metrics via existing import workflow. Three graphical breakdowns remain available from the latest saved import. No migration required.
Important: SUMMARY PRINTED DATE is not necessarily the actual receipt date; this workbook does not establish cashier variance or department mapping. No raw cashier transaction records are persisted.
Not production deployed; npm dependencies not installed in this runtime, so build and live Supabase testing are pending.
