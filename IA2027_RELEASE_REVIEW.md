# AuditNexa 2027 workspace — staged release

This branch is additive. Existing Daily Duty Management, audit lifecycle, authentication, legacy data and dashboards remain in place. The new tab is **Daily Duty Management → 2027 Management**. No hospital SOP content, employee names, user records, figures, or approved thresholds are committed to this public repository.

## Staging sequence (do not deploy directly to production)
1. Obtain and test a private database backup, including authorization and existing tables; record counts before/after. Do not export secrets or patient information into Git.
2. Run the new SQL review file `database-record/IA2027_REVIEW_ONLY.sql` on an isolated staging database with the existing schema. It creates only new ia27 objects, enables RLS, revokes browser-role grants and provides service-role access.
3. Run application build, isolated tests and integration tests with an administrator, a supervisor, a staff member and a user allocated to a different company. Existing features must pass regression tests. Test missing migration behavior, amendments invalidating review, concurrent updates, self-review rejection, N/A requests, month boundaries, overnight shifts and cross-company access.
4. Import the private 2027 workbook through the administration tab. The parser imports 300 catalog entries, including 63 activity references, 26 finance procedures, 12 register definitions, 18 strategic indicator groups, 19 Manager duties, 11 role slots, 62 KPI definitions, 19 compliance entries, 20 implementation actions, 40 dashboard deliveries and 10 clarification items. This is a definition import, not a migration of actual values. Confirm the workbook version and approve SOP clarifications before operational use.
5. Map existing employees to role slots with independent reviewers. Never create another account for the same employee or change the current admin permissions. Link existing duty rosters to SOP references; this snapshots the selected month's occurrences without duplicating completion. Assign periodic duties, dashboard deadlines, finance/calendar items and implementation actions using confirmed dates.
6. Configure independent measurement method, scope, target and weight by employee/month; do not assume proposed targets were approved. Month-end scores remain provisional pending complete reviews, 100% weight and every assigned KPI definition being approved. Non-automatable measures require evidence and independent reviewer.
7. Release after acceptance testing; preserve a known-good deployed version. Roll back application if necessary without dropping the new tables or losing records.

## Implemented in this branch
- Read-only live daily duty indicators in the existing duty page.
- Private workbook ingestion and catalogue browsing, company-scoped role mapping, task allocation and monthly linking of existing V53 roster occurrences.
- Evidence-based planned task submissions, supervisor review/rework/N/A decisions, optimistic revision check and task history; stale linked duty review is invalidated automatically.
- Role-based KPI approval, calculation and independent manual measurement.
- Overview counts, categorized completion progress, XLSX export and browser print.
- Calculation unit tests for normal and adverse scenarios.

## Remaining before final release
- Full authenticated browser-to-database integration and regression testing against the isolated staging database. The deploy preview has built, but has not been connected to staging. Production migration is not authorized by these test results.
- Structured transaction-level IA register forms, specialized strategic numerator/denominator trend dashboards, revenue recovery and outstanding-observation integration beyond generic work/evidence records.
- Automated scheduling of all non-roster periodic activities, approved calendar/working-day rules, leave/reassignment with auditable snapshots and approved external-delay treatment.
- Independent role-scoped KPI plan approval and monthly locking snapshots beyond current verified calculation; no final appraisal or grade is represented until these conditions are approved.
- Native PDF export and notifications. Browser print is available in the workspace.

## Isolated staging database test result
- Created a schema-only baseline of the eight relevant existing dependency tables in a separate free project. The baseline is for isolated staging only; never execute it in production.
- Applied the six-table workspace migration successfully, with RLS enabled for all six tables and direct browser-role access revoked.
- Ran `tests/ia27-staging-db.sql` against synthetic data: all 16 assertions passed, including duplicate prevention, independent review and approval, constraint validation, stale revisions, cross-company integrity, legacy record preservation, original-duty linking, task history and grants.
- Test fixtures were rolled back; no actual employee, audit or hospital data was copied to staging. No Auth accounts were created by the test.
- Earlier 16 isolated calculation checks passed. These tests do not establish complete end-to-end authorization, authenticated workflow or regression readiness.
- Production main branch and database remain unchanged; no production migration or release was performed.

## Phase 2 — specialized assurance workspace (review branch)
- Apply operations and KPI snapshot migrations **after** the original workspace migration, in sequence, first on isolated staging. All objects are new; no existing tables or Auth data are migrated or modified.
- Import the current private master workbook: 300 catalogue definitions and 43 strategic measures (18 groups) are validated. Three register definitions refer back to original duty/roster/finance workflows (R01/R07/R11), avoiding duplicate entry; nine use dedicated structured forms.
- Structured finance procedure results, register calculations, compliance deadlines, implementation actions, clarification decisions, monthly strategic measures and independently verified observation/revenue records, with explicit amendment history and exports.
- Recurring schedule supports daily, weekly, monthly, quarterly, half-yearly and annual deadlines with administrator-approved weekdays, priority, exclusions and staff; no approved dates or public holidays are assumed. Unstarted planned tasks can be reassigned with recorded reasons. Daily/night coverage continues through the existing roster.
- Signed month-end KPI snapshots record source versions, plan and calculated score, with independent approval and append-only revisions; live source changes do not overwrite signed revisions. Historical snapshots are point-in-time records, not a lock on legacy duty entries.
- Proposed target values remain unapproved; no actual values or employee information are seeded. Strategic targets require an approval reference and independent verification.
- Remaining release gate: actual authenticated preview integration with an isolated project, browser regression and acceptance testing (including all legacy workflows), confirmation of staff assignments, policy thresholds/working-day deadlines and specialist SOP interpretations. Native notifications and dedicated PDF generation remain future enhancements; Excel export and browser print are available. Do not deploy to the production branch until these are addressed.
