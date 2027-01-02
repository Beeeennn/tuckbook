# Supabase

## Empty database or local reset

Run `npm.cmd run db:fresh` from the SnapestryDev root. Use the printed `.local/fresh-…` directory as the working directory for a **new local database only**. The script writes a new unlinked database workspace with a unique project ID. It copies no application credentials or linked CLI state and runs no database commands. For a Docker-backed local instance run `supabase start` from that generated directory with the usual local ports free.

The original 001–010 files used `tuckbook_private`. The later rebrand changed local historical files. A raw reset in the repo root still fails at 011. The generator reverses just that rename on a copy, checks the entire historical set against the digest of commit `c025411`, then appends 011 onwards unchanged. Do not link the generated directory, copy it over the root or reinstall the existing scheduler.

Run `npm ci` at the repo root. `npm run test:sql` runs `node scripts/test-account-sql.mjs --fresh` for the generated files and `node scripts/test-account-sql.mjs` for an upgrade from the historical Git baseline. Both use the locked PGlite package with simulated Supabase Auth in memory. The upgrade test requires commit `c025411` in local Git history.

## Existing database

Use the original linked checkout and review [the release checklist](../instructions/CURRENT-STATE.md) before applying pending versions. Keep all previously applied migrations intact.

For the cloud app, continue with [Task 1.4](TASK-1.4.md) and redeploy the updated `photo-access` function.

See [Task 1.3 setup and tests](TASK-1.3.md) for the private R2 bucket, Edge Function secrets, CORS, migrations and hosted checks.

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.
