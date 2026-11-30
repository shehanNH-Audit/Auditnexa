AuditNexa V53.11 - replace-only review patch

App files:
 src/lib/app.functions.ts
 src/components/DutyAccountabilityV53.tsx
 src/routes/_authenticated/dashboard.tsx

SQL (DO NOT DEPLOY AUTOMATICALLY):
 supabase/migrations/V53_11_REVIEW_ONLY_company_association.sql

Deployment order: backup database; approve/apply SQL; map historical rosters to companies using admin duty list; deploy application; test company filters, inactive exclusion, and exports.

Historical assignments with NULL company_id are excluded from company-specific KPIs until mapped. Inactive rosters are excluded from operational KPI totals; they remain in database for audit history.

This is not a completed end-to-end production test. No production DB change has been made.
