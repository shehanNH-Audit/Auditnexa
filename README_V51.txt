V51 — Audit Program Builder / Risk & Control Matrix / Electronic Working Papers
Prepared against the user-supplied application source ZIP (contains V50 files).

UPLOAD TO GITHUB (safe source changes; no DB writes):
1. src/components/AuditProgramV51.tsx — NEW
2. src/routes/_authenticated/audits.$auditId.tsx — REPLACE existing route

DO NOT APPLY THIS SQL UNTIL USER EXPLICITLY APPROVES:
3. supabase/migrations/V51_PENDING_APPROVAL_DO_NOT_APPLY.sql

IMPORTANT: This is a staged implementation, not a completed production rollout.
The new UI will display a clear 'awaiting approved migration' message until the
SQL is approved and executed. It does not modify existing records.

Current implemented UI:
- Audit program steps with objective, risk, control, procedure and criteria
- RCM-style risk/control fields and progress summary
- Workpaper register with population, sample size, method, rationale, results and conclusion
- Sample item register and exception notes
- Preparer submission and independent administrator approval / request changes
- Existing engagement documents remain accessible in their existing tabs

Deferred before go-live:
- Dedicated evidence upload and attachment linking to V51 workpapers; storage policies
- Fully versioned working-paper edits and review note lifecycle
- Detailed program-step signoff, richer sampling import and advanced progress dashboard
- Database migration, staging tests, end-to-end build and production deployment

SECURITY: SQL is additive; includes RLS and triggers blocking self-approval,
locking approved papers, and blocking new child items after approval.
Review the migration in a staging DB first, including private helper function grants,
policy recursion, reviewer separation, permissions, and all write operations.

RECOMMENDED COMMIT:
V51: Stage audit program, RCM and workpaper module pending DB approval

NO PRODUCTION DB CHANGES OR DEPLOYMENT WERE MADE BY THIS PACKAGE.
