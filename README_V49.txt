NAWALOKA AUDIT COMMAND GROUP IA — V49 CORPORATE POWERPOINT

Upload these exact paths to GitHub:
src/components/ExecutivePowerPointExportV48.tsx  [REPLACE V48 FILE, filename stays the same]
src/components/pptxWriterV48.ts             [UNCHANGED writer, include only if not already uploaded]
src/components/nightPptSlidesV49.ts          [NEW]
src/components/NightAuditorPowerPointExportV49.tsx [NEW]
src/routes/_authenticated/night-auditor.tsx [REPLACE, or apply the two-line import/mount patch]
src/routes/_authenticated/risk-monitoring.tsx [same as V48; only upload if not yet deployed]

Night auditor route: If you modified the route after the local snapshot, add the import
import NightAuditorPowerPointExportV49 from '@/components/NightAuditorPowerPointExportV49';
and mount after NightAuditorKpiOverview:
<NightAuditorPowerPointExportV49 supabase={supabase} companyId={companyId}/>

Risk Monitoring V49 executive presentation includes Night Audit section at the end.
Night Auditor page gets its own standalone corporate presentation download.
No database writes or new dependencies. Source is ca_saved_dashboards (Night Auditor Operations).
Night snapshots are latest-per-register and are NOT filtered to the executive month; the PPT labels this explicitly.
V47 verification is not modified. All existing KPI, audit task, finding, and Night Auditor dashboard logic remains intact.

IMPORTANT: These are editable PPTX text/shapes, not screenshot captures.
Verify Cloudflare build after GitHub upload.
Commit: V49: Corporate PowerPoint design and Night Auditor export
