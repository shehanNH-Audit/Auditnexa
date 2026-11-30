# AuditNexa password recovery fix

Updated `src/routes/auth.tsx` to handle Supabase recovery callbacks, validate a recovery session before allowing password changes, display expired-link errors, and clear the reset URL after successful changes.

## Required Supabase configuration (not changed by this ZIP)

Authentication > URL Configuration:
- Site URL: `https://audit-command-group-ia.audit-dashboard.workers.dev`
- Additional Redirect URL: `https://audit-command-group-ia.audit-dashboard.workers.dev/auth?mode=reset`

If using a custom Supabase email template, ensure its recovery link uses Supabase's generated confirmation URL (`{{ .ConfirmationURL }}`), not a hard-coded localhost address.

## Deploy and test
1. Deploy the updated application using your normal Cloudflare Workers process.
2. Confirm Supabase URL configuration above.
3. Request a **new** password-reset email from the deployed AuditNexa login page.
4. Follow the new link and set a password of at least 12 characters.
5. Sign in with the new password.

Do not share reset links or tokens. This fix does not change database records or user roles.
