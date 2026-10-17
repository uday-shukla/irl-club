# Local development on Windows

1. Preserve your current working project folder and its `.env`.
2. Extract the cleaned source into a separate folder and open the inner `IRL-Club` folder in VS Code.
3. Copy the existing `.env` locally into that folder. Preserve its Supabase URL/public key and current local site URL. Do not share or commit it.
4. Use the Node installation that already builds this project. `package.json` requires Node 22.12 or later.
5. Open Terminal → New Terminal, run `npm ci`, then `npm run dev`.
6. Open the printed Local URL. Port 4173 must be free.
7. Run the checks in [TESTING.md](TESTING.md) before building for deployment.

If dependency installation is unavailable, continue using your existing working folder until the clean copy can be installed and checked. Do not remove its dependencies or environment file as a cleanup step.

This is maintenance of the existing configured project. Do not create another Supabase project, reset the database, disable RLS or run completed migrations. See [SUPABASE_SETUP.md](SUPABASE_SETUP.md).
