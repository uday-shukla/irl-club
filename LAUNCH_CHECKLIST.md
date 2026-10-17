# Launch checklist

- [ ] Source matches the working website; layout, routes and functions are preserved.
- [ ] Git contains no real environment file, credential, database backup, member export or generated report.
- [ ] Existing Supabase Owner, catalogues, RLS, permissions, authentication and gateway are preserved.
- [ ] Read-only launch inventory reviewed; all permanent cleanup targets classified explicitly.
- [ ] A private data/file backup exists before permanent deletion.
- [ ] Only confirmed test records/files removed; cleanup results reviewed.
- [ ] Local build, unit, SQL/RLS and browser checks pass.
- [ ] Hosting provider and final HTTPS origin selected.
- [ ] Final public build configuration and exact Auth callback URLs reviewed.
- [ ] Final production build generated after fixture browser testing.
- [ ] Hosted deep links, login/signup/recovery, media, headers and phone behavior tested.
- [ ] Historical signed-link/wider CDN limitations recorded honestly.

A checklist item is not a passing test result. Database cleanup and production deployment have not been performed by source packaging.
