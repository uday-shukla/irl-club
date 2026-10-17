# Deployment preparation

This repository is prepared for Git; it has not been deployed by the cleanup process. Database cleanup also remains a separate reviewed operation.

## Git review

Keep source, assets, tests, package files, all completed migrations, gateway source, example environment and licences. Exclude real environment files, tokens, backups, private exports, dependencies, builds, temporary files and test reports. Review the staged file list before committing. Keep the existing project folder and database backup separately.

This package excludes Git metadata. Create or use the repository you control; any existing local Git history is preserved and should be reviewed before publication. The local development dependencies and environment file do not belong in the commit.

## Build

Use the existing working public Supabase configuration and the chosen HTTPS production origin. Run the checks in [TESTING.md](TESTING.md), then a final ordinary `npm run build`. Upload only `dist` when using a static-host upload, or configure a Git-connected host to run `npm run build` with output directory `dist`.

The included `public/_headers` supplies the existing security and privacy headers. On Cloudflare Pages, `public/_redirects` intentionally contains comments only: use the host's [native single-page application fallback](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering), with no top-level `404.html`. This serves the app while preserving the requested path, query and fragment on refresh. Do not replace the page URL with `/` or add explicit rewrites to `/index.html`. Other hosts need their own equivalent fallback. A Vite preview does not enforce production hosting rules or headers.

## Existing services

Keep the current Supabase project, private buckets, RLS policies, Google/email setup and deployed gateway. Do not run completed migrations or redeploy/replace the gateway as part of repository cleanup. Once the host/domain is chosen, review the exact production Auth callback allowlist and site origin without resetting existing providers.

## Acceptance

Check public pages and deep-link refresh, verified login/signup/recovery, Owner/member permissions, uploads and gateway media, security/cache headers, phone layout and PWA update handling. Publish only after the final configuration is reviewed. A static rollback does not restore the database or Storage files.

[Launch checklist](LAUNCH_CHECKLIST.md) · [Environment](ENVIRONMENT.md)
