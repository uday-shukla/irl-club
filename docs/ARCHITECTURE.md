# Architecture

The React/TypeScript website uses React Router for public/member pages and contextual auth popups, with an existing permission-controlled administrator workspace. Product data comes from Supabase PostgreSQL through the bootstrap, action and authorized detail/history RPCs.

Supabase Auth provides email/password and Google authentication. Join presents email account creation, while Login retains Google and password options. The callback explicitly exchanges a code/token hash; PKCE recovery links must be completed in the same browser profile and origin that initiated them. The popup route map uses `forgot` for `/auth/forgot-password`.

Database functions enforce active/verified account status, current grants and protected Owner rules. Business table RLS complements the SECURITY DEFINER projections/dispatcher. The client does not perform direct business-table mutations.

Media is uploaded/deleted through supported Storage operations; bytes are delivered through the deployed read-only gateway using the current authorizer. Private APIs/media are outside service-worker runtime caches. Uploaded images are represented by temporary browser object URLs, with access invalidated on session/account changes.

Completed migrations record suspension, administrator management, reapplication, catalogue limits, gateway authorization/direct-read cutover, content soft deletion and retained-account Auth deletion. Tests supply isolated Auth/Storage schemas and transport around real local PostgreSQL functions/RLS.

[Security](../SECURITY.md) · [Database](DATABASE.md) · [Testing](../TESTING.md)
