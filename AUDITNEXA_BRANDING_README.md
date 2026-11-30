# AuditNexa branding integration

Product: AuditNexa — Enterprise Audit Management Platform.
Developer credit: Shehan Wijesinghe.

Updated the actual login page, application sidebar, footer, page titles and favicon. Branding assets are in public/branding. Customer company names and operational data are unchanged. No Supabase migration is needed.

To deploy: copy the project files to the existing GitHub repository, keep your existing deployment secrets and environment configuration, run npm ci and npm run build, then deploy through the existing GitHub/Cloudflare workflow after approval.

The source archive intentionally excludes .env.production to avoid distributing environment configuration. Retain your existing .env.production or deployment environment variables in your own repository/hosting settings.

Brand and trademark/domain availability must be verified before commercial launch.
