NAWALOKA AUDIT COMMAND GROUP IA — V48
Executive PowerPoint Generator + Audit Program Progress

WHAT TO UPLOAD TO GITHUB (keep the exact paths):
1. src/components/ExecutivePowerPointExportV48.tsx       [NEW]
2. src/components/pptxWriterV48.ts                       [NEW]
3. src/routes/_authenticated/risk-monitoring.tsx          [REPLACE]

DO NOT replace src/components/RiskMonitoringKpiOverview.tsx.
That V47 component and its existing source-verification functions remain unchanged.

IMPORTANT: The replacement route file was prepared from the latest locally available
repository snapshot dated 6 November 2026, with one additional import and one component
mount. If you have independently changed this route after 6 November, apply ONLY the
following two edits to your current route rather than replacing the whole file:

A. Add this import:
import ExecutivePowerPointExportV48 from "@/components/ExecutivePowerPointExportV48";

B. Immediately after the existing RiskMonitoringKpiOverview element, add:
<ExecutivePowerPointExportV48 supabase={supabase} companyId={companyId}/>

NO NEW NPM DEPENDENCIES, NO SUPABASE MIGRATION.
PowerPoint is built as editable Office Open XML using a local browser ZIP writer.

HOW IT WORKS
- Open Risk Monitoring and select a reporting month in the V48 export panel.
- Click Download Executive PowerPoint (.pptx).
- The presentation includes executive KPIs, category trend charts (editable bar
  shapes), source verification status, engagement progress, task completion,
  program approvals, overdue work and recorded management actions.
- KPI figures use ONLY the selected month of the latest saved import for each category.
- Verification applies only to the same import + measure + reporting month. V47
  all-period signoffs do not automatically verify monthly subtotals.
- Audit program progress is live as of export date, not a historical month-end snapshot.
- Existing audit engagements, tasks and findings are read-only; no records are changed.
- If no recorded actions exist, the slides state that rather than inventing findings.
- The generator produces editable text and shapes. It does not use raster screenshots.

VERIFICATION PERFORMED
- PowerPoint OOXML writer compiled using TypeScript.
- Sample generated .pptx opened successfully in python-pptx and retained editable text.
- V48 TSX passed syntax checking; full application build not run because this
  runtime lacks the project's node_modules. GitHub/Cloudflare build still needs checking.

Suggested commit: V48: Add monthly executive PPTX export and audit program progress
