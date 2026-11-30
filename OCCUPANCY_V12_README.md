# V12 — Hospital occupancy / admissions dashboard
Source inspected: Hospital Occupancy_Dashboard_Last_6_Months.xlsx. The Admissions Data worksheet has header row 5, with Ward Name (B), ADMISSION COUNT (C), Month (D). The source has no Year column. The screenshot is a visual reference, not evidence of a year in this workbook.

V12 adds a dedicated parser to the main Hospital occupancy monitoring area. It computes aggregated ward-by-month admissions and saves those aggregates to the existing ca_metrics table using the established import flow. The interactive dashboard has Floor/Location, Year (when available), Month selectors, a Comprehensive Admission Summary table, monthly count bars and monthly average-daily-count bars. Filters update all views together. Reopen after refresh using latest saved import.

Audit note: monthly admission count is not necessarily bed occupancy. Average daily admission count is monthly admissions divided by days in month, not bed occupancy rate. For this source, February assumes 28 days because the year is absent. Do not interpret the results as bed-days or percentage occupancy.

No SQL migration required; no live Supabase changes or deployment performed. npm dependency installation timed out, so production build has not been verified.
