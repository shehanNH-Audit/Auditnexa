AuditNexa V53 — REVIEW PACKAGE (NOT DEPLOYED)

Replace these three application files in the existing repository:
  src/lib/app.functions.ts
  src/routes/_authenticated/routine-work.tsx
  src/components/DutyAccountabilityV53.tsx (new)

V53_MIGRATION_REVIEW.sql is a PROPOSED migration. Review/approve and apply to the existing Supabase project BEFORE using the V53 tab. No migration has been run.

WHAT IS INCLUDED
- Weekly recurring roster assignment by administrator; individual staff/day/activity/shift
- Staff self-entry for rostered shifts, Sri Lanka time; night shift 19:00–07:00 across midnight
- Structured data for cash, returned drugs, gate passes, linen, stock and staff meals
- Item-level details including medicine/batch/expiry/quantity
- Submission lock; request correction with reason and administrator approve/reject
- Month, quarter, year, week and custom period view; officer filter
- CSV exports: duty summary and item-level lines (Excel compatible)
- Missed duty / completion / exception KPI summaries

IMPORTANT / LIMITATIONS
- Existing Routine Work logs are untouched; V53 is a separate tab and separate data model.
- Recurring assignments must be configured by administrator after migration. Source duty list is a planning reference, NOT a verified roster of current staff. Duplicate returned-drug duty is not automatically created twice.
- Report exports are two structured CSVs rather than a single multi-sheet XLSX or PDF.
- Event audit trail exists for duty saves and approved amendments; administrative roster edits use existing system event logging.
- Roster editing is supported server-side; this UI creates new recurring rosters, not edits existing ones.
- Amendment processing uses multiple Supabase requests; for strict atomicity, replace with one transactional database RPC before high-assurance production rollout.
- The UI uses duty categories selected by staff; administrators should review correct category assignment.
- No build, E2E or authorization penetration test has been completed in this environment.
- Migration and deployment require explicit user approval. Take a database backup and test on staging first.

RECOMMENDED TESTS
1. Admin creates a recurring roster for a night auditor, e.g. Thursday 19:00–07:00.
2. Staff signs in during shift and records cash verification with totals; submit.
3. Staff records itemized returned drugs; export both CSVs.
4. Staff cannot submit outside shift, for other staff, or edit a submitted record.
5. Staff requests correction with reason; admin approves; verify before/after in v53_duty_events.
6. Verify date-based report, overnight shift, quarter boundary, non-admin isolation.

Commit: V53: Add rostered duty accountability and controlled amendments
