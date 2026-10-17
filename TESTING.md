# Verification

Run from the inner project folder:

```powershell
npm run typecheck
npm test
npm run test:db
npm run test:source
npm run build
```

Browser checks require installed Playwright Chromium:

```powershell
npx playwright install chromium
npm run test:e2e
npm run build
```

The final build is necessary because browser tests compile with isolated fixture values. Before publishing, build again with the actual existing Supabase public configuration and production website origin.

## Evidence boundaries

- Unit tests exercise forms, routing, validation, errors, session coordination, media access and related product helpers.
- The database suite runs real PostgreSQL/PGlite functions, triggers and RLS against isolated synthetic accounts. It also verifies retained-account deletion, history visibility, old-identity denial and Owner protection.
- The browser suite exercises the production React UI and real local SQL/RLS behind controlled Auth/Storage transport. Synthetic login/email responses do not certify live provider delivery.
- The source checker verifies imports, assets, migration history, dependency lock agreement, client boundaries and known credential patterns.
- Native independent-session and hosted HTTP harnesses are optional. They require their documented isolated targets and are not part of ordinary cleanup verification.

The account-retention migration is applied only after creating the isolated fixture Owner, matching its preflight. New lifecycle columns intentionally have no client SELECT grant; isolation checks request only their required public columns.

Historical QA reports were removed from the repository because they describe earlier source revisions. Local runtime reports remain ignored. Current cleanup results are supplied separately from the source tree. A Git repository should retain useful regression tests even though the live test records are later removed.

## Remaining hosted checks

Production HTTPS headers, final-domain callbacks, actual phones, installed PWA behavior and wide CDN/historical signed-link coverage are separate live checks. Earlier per-URL Storage cutover passes do not establish global cache invalidation. Do not turn an untested item into a passing claim.

`npm run test:release` retains the optional repeated local verification harness. It writes ignored reports and requires dependency-registry access and browser installation. It never targets the production database.
