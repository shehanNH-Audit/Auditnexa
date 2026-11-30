# Auto Threshold Alerts V4

Upload the project files into the existing GitHub repository, preserving folder structure. This updates the Risk Monitoring component only.

- Saving a threshold immediately evaluates all metrics in the latest import and creates any missing candidate exception records.
- Saving a new import automatically checks it against the currently enabled thresholds.
- Existing investigation status and notes are not overwritten.
- Older cases remain available and are labelled Previous import; a case from the latest import that no longer breaches the current rule is labelled No longer breaching.
- No existing Supabase rows are deleted. No migration is required for this version.

Important: The `ca_exceptions` table stores historical case records. Current breaches are computed dynamically; changing a threshold does not close or delete investigations. The queue currently loads at most 200 historical cases.

Run `npm ci` and `npm run build`, then verify in Cloudflare that the latest deployment is Ready. Test with two thresholds (e.g. 1,000,000 then 500,000), and confirm current breach count changes while investigation statuses are preserved.
