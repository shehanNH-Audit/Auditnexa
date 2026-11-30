# Operational Explorer V6 — saved dashboards

- Source sheet selection and header-row override fix workbooks whose Data sheets have unexpected names or multirow titles.
- A dropdown lists saved dashboards for the selected company; dashboards survive browser refresh and can be reopened.
- The Save action persists **aggregated** KPI, top 15 breakdown groups, and up to 35 date points in `ca_saved_dashboards`. Raw transactions and patient identifiers are not saved.
- Apply `supabase/migrations/20261105110000_saved_operational_dashboards.sql` in Supabase SQL Editor **before** deploying the frontend. Review/approve the migration first. Existing records remain untouched.
- The dashboard does not yet automatically reproduce every original Excel KPI; each workbook still requires validation of source sheet, header row, metric, and reference totals. Only selected KPI is persisted per save.
- Confirm Cloudflare deployment success, select company, upload workbook, choose source sheet/header if necessary, choose metric, Save, then select from saved dashboards dropdown.
