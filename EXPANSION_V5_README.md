# Nawaloka Operational Dashboard Explorer V5

## What this release adds
- A second section on the existing `/risk-monitoring` page, **Operational dashboard explorer**, without replacing Discount Monitoring, automatic alerts or Routine Work.
- Client-side Excel parsing of detailed Data sheets and selectable numeric KPI, breakdown, and date trend charts.
- Filename/sheet profiles for cancellation, discounts, cashier, occupancy, discharges, pharmacy, car park, doctor payments, stock audit, gate passes, nursing compliance, night audit, medical packages, and meal requests.
- Source sheet identification and visible validation warnings. The workbook is processed in the browser and **is not uploaded to Supabase**.

## Important scope and limitations
This is a first-stage **interactive exploratory dashboard** for the additional workbooks, not a fully reconciled, persisted, automatic KRI monitoring system. Workbook layouts and field definitions vary; select the measure and breakdown and verify them against the reference Dashboard sheet. No automatic exception logging or new Supabase tables are introduced for the additional categories. Never treat a gross amount as a net amount without validating the column definition. The original discount module and historical records remain unchanged.

## Install
Extract this ZIP into the existing GitHub repository root, commit the source changes and check Cloudflare build status. No database migration is needed for this update. Build was not run in this environment because dependencies were unavailable.

## Next development step
For each workbook: finalize approved column mappings and metric formulas, reconcile to Dashboard sheet, establish cross-report relationships and safe anonymization, then enable versioned imports and thresholds. Large transaction files should ultimately be processed server-side in chunks with controlled retention and RLS.
