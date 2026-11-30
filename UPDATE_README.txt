GROUP IA ENHANCEMENT UPDATE — 2 October 2026

INSTALL IN YOUR BROWSER
1. Extract Audit_Group_IA_Enhancements.zip.
2. Open the existing audit-command-group-ia GitHub repository on main.
3. At the repository root choose Add file > Upload files.
4. Drag the extracted src folder into GitHub. Keep the src/components, src/lib and src/routes paths. Upload source files, not the ZIP.
5. Commit the changes and wait for the connected Cloudflare build to succeed.
6. Refresh the current application. No Worker name, URL, credentials or dependencies need changing.

This is a cumulative package: it includes the earlier overdue dashboard and milestone CSV update. Use this package instead of the earlier ZIP.
All database additions and the daily reminder job have already been applied to the connected project. Do not run the included SQL again; it is included as a record of the changes.

NEW FEATURES
- Portfolio: overdue card opens a company-filtered overdue audit report; audit/task/company/lifecycle completion; finding closure and overdue-action counts; administrator backup button.
- Each audit: findings, risk/category/department, repeat findings, management response, action owner, responsible auditor, due date, agreed action, closure evidence and administrator verification.
- Stage schedules: planned and actual start/end, target dates and delay days. Stage transitions capture dates going forward. Existing historical dates are not fabricated.
- Risk planning: administrator-assessed risk score (1–25), audit frequency in months and estimated staff days. Existing scores are preserved; the UI labels risk as unassessed until an administrator saves its assessment.
- Report-issued date is separate from final action closure. Open findings prevent the whole audit being marked Closed; use Follow-up after report completion until verified actions close.
- Management navigation: findings charts, deadlines, member workload, risk plan, BAC dashboard, reminders, system history and backup.
- Reports: company/year/member/stage filters; finding risk/status filters; detailed CSV and genuine XLSX export. Export dates remain ISO calendar dates.
- History: actor and timestamps for company/member/access/allocation changes, audit/task/stage/findings/date changes, and backup outcomes. Existing history remains; past unlogged changes cannot be reconstructed.
- Daily in-app reminders: 08:00 Sri Lanka time, items due within seven days, pending document approvals and overdue items; overdue items also appear for administrators. No additional email service or new email schedule is enabled by this update.

ONE-CLICK BACKUP
Admin: Portfolio > Back up all audits, or Management > History & backup.
Choose a save location if the browser asks. The app fetches every allowlisted table in pages and every registered document version, retries file downloads up to three times, and saves a ZIP only after every download succeeds. A visible progress counter shows document downloads.
Includes programs, working papers, drafts, final reports, other documents, companies, profiles, role/allocation records, audits, tasks, findings, feedback, milestone/stage dates, audit history, notifications and system history. Includes JSON and CSV, original storage paths, a manifest with file counts and SHA-256 checksums.
Does not include passwords, login sessions, SMTP secrets or hosting secrets. Unregistered/orphan storage uploads are not audit records and are not included.
Chrome/Edge with file-save support writes the archive incrementally; other browsers download a Blob (500 MB limit). ZIP format limit: 4 GB / 65,535 entries. Keep the app quiet while exporting; this is a sequential export rather than a database transaction snapshot.
Restore is a controlled administrator process using the JSON records and original storage paths. No automatic restore/overwrite button is provided.

VALIDATION
- TypeScript and Cloudflare production build passed.
- Database tests verified member/admin row visibility, denied direct planning writes, daily reminder deduplication, closure guards and stage date capture; test fixtures were rolled back.
- Server authorization tests verified administrator-only backup, revoked-user denial, table allowlist and member field restrictions.
- ZIP tested using CRC32, streamed output, Unicode/empty files and Python extraction. XLSX opened successfully with openpyxl, including literal formula text and numeric data.
- Management, dashboard and audit enhancement components rendered with representative fixture data.
- Live authenticated browser checks remain after this source is deployed.


ROUTINE WORK MODULE UPDATE (05 NOV 2026)
1. Before deploying the updated app, open Supabase SQL Editor for the existing project.
2. Run the complete SQL file: database-record/migrations/20261105_routine_work.sql
   This creates the Routine Work activity master and work-log tables and seeds the initial activity list.
3. Upload/replace the updated source files from this package in the existing GitHub repository.
4. Run `npm ci`, then `npm run build`, and deploy using your existing deployment process.
5. Sign in and open the new “Routine work” item in the left navigation.

The module includes Daily, Monthly, Other & Surprise and Activity Master views; activity editing;
work-log recording; assignee, status, time spent, summary, exceptions and evidence references;
administrator review comments; and CSV export. Daily/monthly views show recorded work logs.
This release does not automatically create daily/monthly occurrences, store evidence files, or
send reminders. Evidence references can point to files stored in your existing approved repository.

IMPORTANT CONTROL BOUNDARY:
Operational reconciliations, stock custody, goods receiving, payment approval and clinical decisions
remain management responsibilities. Internal Audit records independent testing and exceptions only.
Activities marked “Proposed / not verified” are not represented as implemented controls.

TEAM MEMBER PERMANENT DELETE OPTION (05 NOV 2026)
- Team > Actions now includes Delete for members other than the currently signed-in administrator.
- A confirmation dialog explains that the action is permanent and cannot be undone.
- The server enforces administrator authorization and prevents an administrator from deleting their own account.
- The member's sign-in account, profile, role and company allocations are removed.
- Existing audit records, findings, tasks, documents, feedback and routine-work logs are retained. Personal assignment/creator references are cleared so historical records are not deleted with the member.
- This is different from Revoke: Revoke disables access but keeps the member record available for later restoration; Delete permanently removes the member account.
- Deploy this source update after the Routine Work migration has been applied, because the deletion routine also preserves references in the Routine Work tables.
- Dependency installation timed out in this environment, so run `npm ci` and `npm run build` in your normal repository environment before deploying.
