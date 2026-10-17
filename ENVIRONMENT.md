# Environment

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Existing Supabase HTTPS project origin. |
| `VITE_SUPABASE_ANON_KEY` | Existing public publishable or legacy anon key. |
| `VITE_SITE_URL` | Website origin: localhost for development, final HTTPS origin for production. |

These three values are compiled into the browser build. Never use a service-role/secret key, database password, SMTP password or Google client secret in a `VITE_` variable. Server-managed gateway credentials stay in Supabase's server environment.

Keep the existing `.env` on your computer. `.env.example` contains placeholders only and is suitable for Git. The build rejects unknown VITE variables and privileged key formats. A production URL change requires a new build.

Development and preview use port 4173. Browser tests supply their own isolated public fixture values. Their output is not a deployable production build.

Optional local test variables are documented in [TESTING.md](TESTING.md), [tests/database/CONCURRENCY.md](tests/database/CONCURRENCY.md) and [tests/live/README.md](tests/live/README.md). Test tokens, database connection strings, reports and exports must remain outside Git.
