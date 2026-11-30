# Pharmacy Locations Sales Dashboard V15

Source verified: `PHARMACY LOCATIONS SALES ANALYSIS – MARCH 2026(1).xlsx`, worksheet `Data`, row 1 columns `DATE`, `LOCATION`, `AMOUNT`. Dates are Excel serial values; location labels include nonbreaking spaces.

The main Continuous Audit & Risk Monitoring > Pharmacy sales importer now detects these fields, aggregates sales by date and location, previews source counts/totals, and saves aggregate metrics to the existing `ca_imports` and `ca_metrics` tables. The dedicated dashboard displays a location dropdown, date-wise sales, sales by location, daily bar trend, and daily line trend. Changing the location updates all views. Latest saved import is reloaded from Supabase after refresh. No database migration required.

Deploy only after testing against the uploaded March workbook and confirming totals. No production deployment or Supabase mutation was performed in this package build.
