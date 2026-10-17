# Security boundaries

Browser users receive only their authorized projections and use the existing RPC dispatcher for business writes. The 27 business tables retain RLS, scoped column grants and restrictive suspension policies. Private SECURITY DEFINER helpers pin a safe search path and are not client-executable. Keep these boundaries when maintaining the application.

## Accounts and permissions

The Owner assignment and Owner role are protected at the database layer. The permission catalogue has 19 current entries. Ordinary administrators receive only the grants explicitly assigned by the Owner. Circle management does not grant private registration-answer access. Role/permission changes are enforced on the backend and audited.

Suspended accounts have a restricted status/support/appeal surface and no normal signed-in access. Auth deletion retains an anonymized inactive historical profile and records, removes administrator grants and denies restoration of that login identity. New signups do not inherit earlier UUID-linked records or permissions. Retained answers/reports/audits can still contain personal information.

## Content and consent

Circle/Moment soft deletion removes content from ordinary views while preserving records. Dedicated delete permissions are required; previously published/non-draft Moments also require publishing permission. Recovery is Owner-only. Reapplication needs an explicit authorized allowance and enters the normal pending workflow. Connections require separate participant choices and current attendance/opt-in eligibility.

## Media

Keep both existing Storage buckets private and the restrictive direct-read cutover installed. The website obtains bytes through `irl-media-gateway`, which validates presented sessions and current authorization and returns no-store responses. New direct client downloads/signing are restricted. Hosted cutover tests cover only the tested URLs/identities; historical signed URLs and broader CDN coverage remain separate verification.

Uploads and two-phase file deletion use supported Storage APIs with current verification, folder, media state and permission checks. Never delete Storage metadata rows with SQL. Ownership blocks Auth deletion until the user's files are handled safely.

## Secrets and local tests

No privileged key belongs in browser code, VITE configuration, Git, issue reports or screenshots. Test credentials and data exports stay local/private. Automated tests use isolated synthetic records and are not a substitute for hosted Auth/Storage or production checks. Preserve third-party licence notices and required credits.
