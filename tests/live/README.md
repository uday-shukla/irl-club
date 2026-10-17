# Optional live last-seat checks

**Syntax checked only; actual hosted execution is NOT VERIFIED.** This script sends simultaneous independent HTTP requests to a Supabase project you configure later. It does not run during the coding phase or request your credentials. The optional native multi-connection alternative is [CONCURRENCY.md](../database/CONCURRENCY.md).

Use an isolated staging project you control. The script changes real staging registrations; never run it against unsuspecting pilot members or production events. It needs Node 24 and actual verified eligible test accounts. Test-only local fixture users are not real sessions.

1. Apply all seven migrations to a fresh staging project and configure Auth/Storage. Prepare a free, future, published Moment with **exactly one remaining place**. Enable or disable its waitlist intentionally.
2. Use 2–10 distinct eligible verified members in independent browsers. Their existing registrations must match the scenario: none for Instant Join; matching pending requests for approval. Obtain temporary session access tokens privately on your own computer. Never paste them in chat, GitHub, screenshots or VITE variables.
3. In the project root create an ignored, private `.env.live` with one `NAME=value` per line. Variable names: `LIVE_SUPABASE_URL`, `LIVE_PUBLIC_KEY`, `LIVE_MOMENT_ID`, `LIVE_MODE=join`, `LIVE_MEMBER_TOKENS` (comma-separated tokens), optional `LIVE_ANSWERS_JSON` (JSON keyed by actual question UUIDs).
4. Approval mode uses `LIVE_MODE=approve`, `LIVE_REGISTRATION_IDS` in the same member order, and `LIVE_ADMIN_TOKENS` containing **at least two different authorized approver sessions**. A lone copied session does not satisfy the independent-approver check.
5. From Windows Command Prompt in the project root run:

```bat
node tests/live/capacity.mjs
```

The script never prints tokens, response payloads or provider diagnostics. A failure prints a fixed instruction and exits nonzero. Join/approval assertions cover enabled/disabled waitlists, actual per-member status and the final aggregate count. Provider/eligibility/setup errors fail instead of being counted as acceptable full-capacity rejection.

6. Verify the guest roster independently with the owner. Repeat both modes and both waitlist settings using fresh isolated test Moments. Then cancel the confirmed booking while a new eligible member joins, verify the **oldest eligible approved** guest is promoted, run two cancellations simultaneously, and test cancellation/rejoin and forbidden capacity reduction. Native source automates these eight transaction scenarios; hosted cases must also be accepted on your actual setup.
7. Remove `.env.live` and its temporary credentials after testing, and clean up the staging bookings/fixtures through authorized application/provider operations. Never export that file.

No local or staged script can certify every production failure mode. Actual provider sessions, mail, private blob delivery/deletion, installed devices, deployment headers and operations remain separate acceptance checks in [LAUNCH_CHECKLIST.md](../../LAUNCH_CHECKLIST.md).
