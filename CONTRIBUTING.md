# Maintaining IRL Club

Preserve the existing website design, public routes and member/host workflows. Make focused maintenance changes, with a backup and a clear purpose.

Keep completed database migrations immutable. Record new schema changes in a new guarded migration and inspect the current database before applying it. Never reset the existing project, disable RLS, broaden browser business writes, expose private projections or bypass Owner protection to solve an application error.

Keep account status, administrator permissions, Circle restrictions, content removal and connection consent separate. Use the existing action/read RPCs and deployed media gateway. Protect registration answers, private locations, reports and historical snapshots according to the caller's current permissions.

Run the checks appropriate to a change and report which were actually executed. Keep isolated fixtures under `tests`; exclude runtime reports and credentials from Git. Rebuild with real public configuration after browser tests. Preserve local asset licence notices and the product's accessibility and responsive interactions.
