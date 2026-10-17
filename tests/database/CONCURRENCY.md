# Optional genuine independent-session PostgreSQL checks

**Included and syntax-checked; not executed/certified in this delivery environment.** PGlite tests are real SQL/RLS tests on a single engine; they cannot prove simultaneous independent PostgreSQL transactions. The native test attempted here could not be initialized: this runtime provides only the root execution identity and rejected starting an unprivileged process, while PostgreSQL requires an unprivileged server. No sandbox bypass or permanent system account was created. Do not interpret that environment limit as a passed race test.

`concurrency.mjs` uses the `pg` development dependency and separate pool connections, each with its own BEGIN, JWT subject, authenticated role and COMMIT/ROLLBACK. It is an optional test service, **not an app dependency**. It refuses remote hosts, production names or any existing table in the target public/auth/storage schemas. It never drops an existing schema/database and never accepts a Supabase service key.

## Windows option

Only if you want native local race evidence before connecting Supabase:

1. Install PostgreSQL 17 on a computer you control, using its ordinary installer/service account. You can instead use your eventual isolated Supabase staging project and the HTTP/manual checks described below; native PostgreSQL is not required to run IRL Club.
2. Open PostgreSQL SQL Shell (`psql`) from Start. Connect to localhost and the `postgres` maintenance database with the local database administrator. Keep its password private. Create a **new empty disposable test database**, using a fresh name for each run:

```sql
create database irl_test_concurrency_run1;
```

3. In Windows PowerShell, from the `IRL-Club` project folder, install the locked dependencies and set a process-only test URL. Replace the marked local username/password/port according to your installation. URL-encode reserved password characters; do not put this URL into VITE, source control or a shared screenshot.

```powershell
npm ci
$env:CONCURRENCY_TEST_DATABASE_URL = 'postgresql://YOUR_LOCAL_USER:YOUR_URL_ENCODED_LOCAL_PASSWORD@localhost:5432/irl_test_concurrency_run1'
npm run test:concurrency
Remove-Item Env:CONCURRENCY_TEST_DATABASE_URL
```

4. A passing run reports eight scenarios. An empty new database is required; rerunning against an already populated test database intentionally fails. Review evidence, then remove the disposable test database through your own PostgreSQL administration tool when finished. The harness may create the ordinary `anon`/`authenticated` cluster roles if absent; use an isolated local test installation.

## Scenarios implemented

| Scenario | Actual invariant asserted |
| --- | --- |
| Two verified members claim the final Instant Join seat | Exactly one confirmed and one waitlisted; confirmed/attended count never exceeds capacity. |
| Instant Join with waitlist disabled | Exactly one accepted; the other receives only the expected full/closed business rejection. |
| Duplicate concurrent Join from one member | One registration and one accepted request; duplicate is rejected. |
| Two independently authorized approvers | Only one confirmed request; the other follows the enabled waitlist. |
| Two approvals with waitlist disabled | One approval accepted; the other is rejected for full/closed capacity. |
| Member cancellation races a newcomer | The older eligible waitlisted guest is promoted before the newcomer. |
| Duplicate cancellations | One cancellation succeeds; exactly one queued guest gains the place. |
| Member and host cancellation race | No double promotion; unexpected errors/deadlocks fail the harness. |

Each checks unique Moment/member registration and aggregate capacity. Local Auth/Storage-owned tables are isolated test contracts so the **database transaction logic** is tested; this is not GoTrue, Google, SMTP, PostgREST or hosted Storage certification. The fixtures apply all 15 recorded migrations, with the retention upgrade applied after the isolated Owner exists; never install fixture schemas/users in a production Supabase project.

For actual hosted concurrency use [tests/live/README.md](../live/README.md) or two independent browsers against isolated staging. Test Join, approval, disabled waitlists, FIFO cancellation/promotion and duplicate/cancel/rejoin, and keep owner roster evidence. These executions remain required before claiming production race verification; they require the real external test service, not additional application coding.
