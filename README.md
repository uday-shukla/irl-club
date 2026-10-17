# IRL Club

**Your next favorite memory starts here.**

A web app for discovering hosted Moments, joining Circles and connecting after shared experiences. The member and administrator website in this repository matches the supplied working project. The stack is React, TypeScript, Vite and Supabase, with locally bundled photography and fonts.

## Continue the existing project

This source package uses your existing Supabase project. Keep its configuration, accounts and deployed functions. The 15 files in `supabase/migrations` are the project's database history; **do not run them again** on the configured project.

Keep the previous working folder as a backup. Copy your existing `.env` locally into a separate extraction when running this source. Never commit that file. Dependencies and build output are excluded from the repository.

```powershell
npm ci
npm run dev
```

Open the Local URL printed by Vite (port 4173). If it is already occupied, stop the other development server first.

## Verify and build

```powershell
npm run typecheck
npm test
npm run test:db
npm run test:source
npm run build
```

Browser tests use isolated service fixtures and require Playwright Chromium (`npx playwright install chromium`). Run them with `npm run test:e2e`. They generate a fixture build; always run a final ordinary `npm run build` with your real public configuration before deployment. Production output is `dist`.

## Project layout

- `src`: member pages, authentication, administrator workspace and shared components.
- `public`: product assets, fonts, icons and hosting headers/redirects.
- `supabase/migrations`: completed schema and maintenance history.
- `supabase/functions/irl-media-gateway`: the deployed media gateway source.
- `tests`: automated regression and security checks with isolated records.
- `docs`: architecture, database, administrator and troubleshooting references.

## Guides

[Local setup](SETUP.md) · [Environment](ENVIRONMENT.md) · [Existing Supabase](SUPABASE_SETUP.md) · [Testing](TESTING.md) · [Deployment](DEPLOYMENT.md) · [Launch checklist](LAUNCH_CHECKLIST.md) · [Security](SECURITY.md) · [Asset credits](CREDITS.md)

## Launch data

Source files do not contain the hosted user/event database. Repository cleanup does not delete Supabase records. The separate launch inventory is read-only; permanent cleanup requires a reviewed scope and a private backup. Keep the protected Owner, catalogues, security policies, authentication configuration and gateway intact.
