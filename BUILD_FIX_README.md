# Fix for Cloudflare failed builds #539cf953 and #7367cb1e

## Root cause
Cloudflare runs `npm clean-install` (`npm ci`) before your configured build command. The previous deployment added `xlsx` to `package.json` but not `package-lock.json`, so npm stopped with EUSAGE and missing packages including `xlsx`, `adler-32`, `cfb`, and `codepage`.

## Easiest fix (single-file upload)
1. Download the separate `package-lock.json` file supplied with the answer.
2. In GitHub, open the **main** branch of the repository connected to Cloudflare.
3. In the repository root, replace the existing **package-lock.json** with the downloaded file. Do not put it inside a new folder or commit a second copy with a different filename.
4. Commit the change to main. The existing Cloudflare Git integration should trigger a build.
5. In Cloudflare, check the latest deployment build log. It should proceed past "Installing project dependencies"; any *different* error further down will need separate diagnosis.
6. When the deployment is Ready, visit `/risk-monitoring` signed in as administrator.

## Alternative
Use the complete updated project ZIP (all files at repository root, not as a subfolder) if GitHub is missing the earlier module files; the package lock fix alone cannot restore missing application code.

## Scope and safety
- No production database records were changed while preparing this GitHub fix.
- `package-lock.json` was completed using published xlsx@0.18.5 package integrity metadata and known transitive dependency metadata.
- Full npm install/build could not be tested locally because registry.npmjs.org was unreachable in this workspace. Offline `npm ci --dry-run` advanced beyond the previous EUSAGE error but stopped on an uncached existing dependency.
- Existing Cloudflare deployment remains active until a new deployment succeeds.
