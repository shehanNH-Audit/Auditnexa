AuditNexa branding asset kit — NOT A FULL APP REPLACEMENT

Includes the approved AuditNexa logo, icon/favicon assets and a reusable React component.

1. Copy public/branding/* into your existing repository public/branding/.
2. Copy src/components/AuditNexaBrand.tsx into src/components/.
3. In the actual AppShell and login component (not included in the V52-only patch), import AuditNexaBrand and render it where the current Audit Command brand is displayed.
4. Use <AuditNexaBrand compact /> for the sidebar and <AuditNexaBrand /> for login/about.
5. Use <AuditNexaCredit /> in the About/footer section.
6. Update page title, description and favicon link in the application's real root route/index.html after reviewing those files.
7. Keep company/customer name, Supabase project, routing, auth, migrations, and data unchanged.

IMPORTANT: This is a safe additive asset kit, not a fully applied platform-wide code patch. The V52 files supplied do not include the AppShell, login, root route or index.html. Upload your CURRENT FULL application source ZIP (excluding node_modules and secrets) so those files can be patched accurately and tested. No database or deployment action was taken.

Before public sale: confirm brand trademark/domain availability and ownership/licensing rights.
