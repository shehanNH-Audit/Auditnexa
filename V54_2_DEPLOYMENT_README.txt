V54.2 STAGING PATCH — DO NOT DEPLOY DIRECTLY TO PRODUCTION.
1. Back up Supabase and review/apply V54_2_MIGRATION_REVIEW_ONLY.sql separately.
2. Set AUDITNEXA_PUBLIC_URL to the HTTPS app origin in Cloudflare Workers.
3. Configure Supabase Auth Redirect URLs for https://YOURDOMAIN/auth?mode=reset.
4. Configure Supabase recovery email template as branded AuditNexa invitation/password setup.
5. Ensure SMTP delivery and rate limits, test email links and first-time password setup.
6. Existing members require a password reset. Admin accounts without passwords need an initial password setup.
7. Test member expiry after 60 days, admin exemption, revoked/not invited access, reset links and login before deploying.
8. Password recovery uses Supabase email recovery links, not a separately implemented invite token system.
9. Rollback: restore original four application files; do not remove the nullable column.
