# AuditNexa — Netlify testing clone

This is a Netlify-adapted copy of the AuditNexa application. It is intended for a separate testing deployment and must be connected to a NEW Supabase testing project before use. It does not deploy or modify the existing Cloudflare Worker or its database.

## Netlify build settings

The included `netlify.toml` configures:

- Build command: `npm run build`
- Publish directory: `dist/client`
- Node.js: 24

The Vite configuration uses the official `@netlify/vite-plugin-tanstack-start` adapter. Netlify runs TanStack Start server rendering and server functions through its Functions platform.

## Deploy from a ZIP

1. Create a new site in Netlify: https://app.netlify.com/.
2. Choose the manual/drag-and-drop deployment flow only for a static preview if Netlify asks for prebuilt output. For this full-stack app, use a Git-connected deployment or Netlify CLI after extracting this ZIP; do not upload only `dist/client` because server functions are required.
3. Put the extracted project files at the repository root, commit them to a NEW private Git repository, and connect that repository to a NEW Netlify site.
4. Netlify should read `netlify.toml`. Confirm the build command and publish directory above.
5. Add the environment variables listed below in Netlify Site configuration → Environment variables.
6. Deploy and test the site before adding any real audit information.

## Required Netlify environment variables

Create a NEW Supabase project for testing first. Do not reuse the production Cloudflare project's credentials if the intention is to keep the clone independent.

Set these variables in Netlify (never commit real values):

- `VITE_SUPABASE_URL` = new testing project's Project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` = new testing project's publishable key
- `SUPABASE_URL` = same testing project's Project URL
- `SUPABASE_PUBLISHABLE_KEY` = same testing project's publishable key
- `SUPABASE_SERVICE_ROLE_KEY` = testing project's server-only service role key; server-side only, never use a `VITE_` prefix
- `AUDITNEXA_PUBLIC_URL` = exact deployed Netlify site URL, e.g. `https://your-site.netlify.app`

The `.env.example` file contains placeholders only. The original `.env.production` file and Cloudflare-specific deployment configuration were deliberately excluded from this Netlify package.

## Supabase setup and safety

- Create a separate testing Supabase project and configure its Auth email/SMTP settings.
- Review the SQL migration files before applying them. Do not blindly run every file: files marked `PENDING`, `DO NOT APPLY`, or `REVIEW ONLY` require review and approval first.
- Establish a test administrator in the new project using the approved schema and invitation workflow.
- Configure the new Netlify site URL in Supabase Authentication URL configuration and add the required redirect URL for `/auth?mode=reset`.
- Test admin login, invitation, password setup/expiry, member isolation, audit assignments, approvals, file uploads/downloads and exports.

## Important limitations

This ZIP has been adapted for Netlify, but a full dependency install and production build could not be run in the preparation environment because the npm registry was unreachable. Netlify's first build must therefore be treated as a validation build. Resolve any build-log errors before operational use.

The database has NOT been cloned or migrated by this ZIP. No production data or authentication settings were changed. The existing Cloudflare deployment remains separate and unchanged.
