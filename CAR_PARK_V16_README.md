# Car Park dashboards V16
Eight report-specific selectors: Entry, Exit, Free Out, Inpatient, Login Activity, Payment, Season, Settlement.
Upload each Excel separately; importer detects a transaction-like table in the workbook and calculates daily and dimension summaries. Preview before saving; save aggregate metrics in existing ca_imports and ca_metrics. Separate tagged filenames [CP:type] and file hashes prevent overwriting other car park report types. Saved report dropdown and filters provided.

IMPORTANT: This is a generic field-matching implementation for the eight formats, not a pixel-perfect reproduction of the Excel screenshots. Verify each report's mapped columns, counts, and amounts before production use. Some workbook formats may require follow-up mapping. Workbook-derived aggregate labels can contain identifiable names or EPF numbers; ensure authorized access. Do not upload without checking data governance.

No database migration; no destructive changes; no deployment performed. Build not yet verified.
