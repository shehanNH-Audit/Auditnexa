AuditNexa — support auditors and assignment reporting

1. Apply AUDIT_SUPPORT_ASSIGNMENTS_MIGRATION.sql in Supabase SQL Editor BEFORE deploying the changed code.
2. Copy the five src files to their matching GitHub paths and deploy your existing Cloudflare Worker.
3. Create/edit an audit: select one lead and multiple support auditors (company-allocated members only).
4. Audit details shows the support team; Audits list filters by auditor, role, stage and company.
5. Export assignments (CSV) opens in Excel and includes lead, support team, stage, priority and dates.
6. Changes to support assignments are recorded in the existing audit event log.

Existing lead auditor and lifecycle permissions remain unchanged. Support assignment does not automatically grant the right to move stages or edit audit programs. Existing audits retain their lead and start with no support assignments until entered.

Deployment requires testing with admin and member accounts. Do not share the Supabase service role key.
