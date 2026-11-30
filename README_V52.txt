V52 — AUDIT UNIVERSE & RISK-BASED COVERAGE

FILES TO UPLOAD TO GITHUB
1. src/components/AuditUniverseV52.tsx (NEW)
2. src/routes/_authenticated/plan.tsx (REPLACE ONLY IF YOUR PLAN ROUTE IS STILL THE NOV 10 SNAPSHOT)

IF YOUR CURRENT PLAN ROUTE HAS CHANGED, DO NOT OVERWRITE IT. Integrate manually:
  import { AuditUniverseV52 } from '@/components/AuditUniverseV52';
  Insert in PlanPage before the overdue-only checkbox:
  <AuditUniverseV52 companyId={companyId} audits={auditList.map(a => ({id:a.id,company_id:a.company_id,code:a.code,title:a.title}))} />

DATABASE — NOT AUTHORIZED
supabase/migrations/V52_PENDING_APPROVAL_DO_NOT_APPLY.sql is a proposal for review only.
Do not upload/run it in production without explicit approval.
The V52 component shows a pending-setup message until the tables exist.

WORKFLOW
Annual Plan → select company → Add auditable area → select area → Link engagement → Link V51 program step.
Linking does not duplicate or modify the existing audit program.

DATA SAFETY
No changes to existing V51, audit, finding, dashboard or routine-work tables.
No records are automatically seeded; no invented hospital data.
Risk score is residual likelihood × impact (1–25); selection reason must be entered by the auditor.

TESTING LIMITATIONS
Static source integration prepared. Full build and live user-role workflow not verified. Existing project snapshot is from Nov 10, and may not reflect more recent changes.
