# Discount re-import V3 — same Excel workbook supported

The previous build saved the original workbook hash, so the same unchanged workbook could not be saved after a calculation correction. V3 uses a versioned hash (`discount-v3:` + SHA256 of workbook bytes) for the Discounts category. This allows the original workbook to be reprocessed once using the validated Data-sheet parser without deleting previous imports.

1. Upload the contents of this project folder to the root of the GitHub repository, preserving all paths.
2. Verify the new Cloudflare deployment says Ready (not Failed).
3. Open Risk Monitoring > Discounts; upload the SAME original workbook.
4. Check preview totals, then Confirm and save dashboard data. A successful save should report 272 daily metrics for the 68 reporting days in the supplied workbook (4 KPIs per day).
5. Lower dashboard selects latest saved import and shows four discount KPI cards.

Existing historical imports and audit data are preserved. No database migration required. The project was source-inspected but not built/deployed in this environment. If the UI still shows old generic cards, verify the latest Cloudflare build is Ready and refresh the browser.
