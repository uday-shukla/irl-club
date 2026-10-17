# Existing Supabase project

Authentication, database tables, administrator roles and private Storage are already configured. Use that project. The 15 SQL files in `supabase/migrations` preserve the completed installation history through account retention. **Do not reapply them or use a database reset.**

The newly included `202610150001_auth_account_retention.sql` is the same migration previously applied successfully through SQL Editor. Its presence in Git records the deployed change; it is not a request to run it again.

The media gateway remains `irl-media-gateway`; its source is included under `supabase/functions`. Its handler verifies presented sessions and calls the current database authorizer before delivering media. The function's anonymous entry point is intentional for permitted public-reference images. Preserve its existing deployment configuration, server-managed credentials and restrictive direct Storage read policy.

## Database boundaries

- 27 business tables retain RLS and restrictive authenticated suspension policies.
- Browser clients use the existing action/read RPCs; they have no direct business write grants.
- The protected Owner assignment and Owner-role triggers remain installed.
- Separate administrator permissions control details, private answers, Circles, connections and content deletion.
- Both media buckets remain private. File uploads/deletions use the Storage API; do not delete `storage.objects` rows with SQL.

## Users and history

Suspension is reversible and preserves the login account. Auth dashboard deletion is permanent: the login is removed, its historical profile is anonymized/inactive, related records remain, and the protected Owner cannot be deleted. A later signup uses a different ID. Historical answers/reports may still contain personal information; profile anonymization is not full data erasure. Accounts owning Storage files need a separate file-preservation/removal plan.

## Deployment URLs

Once the final HTTPS website origin is known, review only the production Site URL and exact callback allowlist needed for that origin. Preserve the existing project URL, public key and Google provider setup. The frontend callback routes are `/auth/callback` and `/auth/callback?next=/auth/reset-password`. Do not share confirmation/recovery URLs or store server secrets in browser variables.

[Database reference](docs/DATABASE.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)
