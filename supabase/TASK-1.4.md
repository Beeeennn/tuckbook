# Task 1.4 — connect Tuckbook to Supabase

The cloud adapter is opt-in. Opening `Tuckbook.html` or `Tuckbook-Demo.htm` still runs the offline demo. The cloud version starts with your verified account and its own data. Demo photos, sample users and simulated purchases stay local.

## 1. Check the existing setup

Use a development Supabase project and your private R2 bucket. If you already set up CORS, keep that policy. Confirm the [Task 1.3 settings](TASK-1.3.md) for the `pending/` one-day lifecycle rule, bucket-scoped S3 keys and five Supabase Edge Function secrets. Check the prefix carefully before saving any deletion rule. Published images use `photos/`.

Use PowerShell in the project folder. These examples use the Supabase CLI version found in this workspace. If necessary, sign in with `npx.cmd supabase@3.8.0 login` and link the intended project with `npx.cmd supabase@3.8.0 link --project-ref YOUR_PROJECT_REF`.

```powershell
Set-Location "C:\Users\benja\OneDrive\Desktop\tuckbook"
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

The first three migrations cover the schema, privacy policies and photo reservations. The fourth is [20261224000400_cloud_adapter.sql](migrations/20261224000400_cloud_adapter.sql). On a project with the first three recorded, only the fourth should be pending. If you used SQL Editor to create tables manually, reconcile that history before pushing duplicate changes.

## 2. Apply the migration and update the function

Once the dry run matches the intended project and migrations, run

```powershell
npx.cmd supabase@3.8.0 db push --remote
npx.cmd supabase@3.8.0 functions deploy photo-access --use-api
```

**Redeploy even if you already deployed Task 1.3.** The same function now verifies membership changes, guest status and photo claims. Its per-function JWT setting permits the guest PIN exchange. Member operations require a verified Supabase account token. Keep `tuckbook_private` outside the exposed Data API schemas.

In the test project's SQL Editor run [the Task 1.4 test](tests/task_1_4_cloud.sql) as a single script. It rolls back after checking limits, different roles, guest claims, revoked access, private drafts and host isolation. If you have not run the [Task 1.1](tests/task_1_1_rls.sql) or [Task 1.3](tests/task_1_3_photo_access.sql) tests yet, run those separately too.

## 3. Set up email codes

Enable email sign-in and new signups in Supabase Authentication. In the email templates, set both **Magic Link or OTP** and **Confirm signup** to include the code. An example template body is

```html
<p>Your Tuckbook sign-in code is <strong>{{ .Token }}</strong>.</p>
<p>Enter it in the same browser where you requested it.</p>
```

The default mail service restricts delivery to project team addresses. Configure custom SMTP before inviting testers outside your team. See [Supabase email codes](https://supabase.com/docs/guides/auth/auth-email-passwordless) and [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp).

## 4. Run the cloud version locally

Copy [cloud.env.example](../cloud.env.example) to `.env.cloud.local` in the project root. Replace the two placeholders using your Supabase project URL and **publishable** key. Keep the first line enabled.

```dotenv
VITE_USE_CLOUD=true
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

Only public configuration belongs here. [Vite embeds these values in the website](https://vite.dev/guide/env-and-mode). R2 credentials, Supabase secret keys and service role keys belong only on the server.

Run `npm.cmd run dev:cloud` and open `http://localhost:5173`. The new QR dependency is installed in this workspace. On a fresh checkout, run `npm.cmd install` first. Allow this exact origin in both R2 CORS and the Edge Function secret `APP_ORIGINS`. Restart Vite after changing the environment file.

## 5. Host the site for a two-phone test

1. Build with `npm.cmd run build:cloud`. Publish **dist-cloud** to an HTTPS static host. For a hosted build, supply the three public environment variables in the build settings. An ignored local environment file will not be present on a build server.
2. The included [Cloudflare Pages rewrite](../public/_redirects) serves the app for `/e/*` invitations. On other hosts configure the same fallback to `/index.html` and preserve the URL. See [Cloudflare routing](https://developers.cloudflare.com/pages/configuration/redirects/).
3. Add the exact HTTPS origin to R2 CORS and the comma-separated `APP_ORIGINS` secret. Update the Supabase Auth site URL to your hosted site. Use the hosted address when generating QR codes. A phone scanning a localhost invitation will look for a server on that phone.
4. On phone A, sign in by email, create an event and open **Invite**. Leave that tab open. The host PIN is visible in the tab that created or regenerated it. The database stores a hash. If the original tab is gone, regenerate the PIN before sharing.
5. On phone B, scan the contributor QR, enter a name and PIN and upload a photo. Interrupt a second upload and retry. Confirm the first phone sees one copy of each photo. Visible tabs refresh about every ten seconds. A guest can see their upload count without browsing other photos.
6. On B, select **Sign in & claim photos** in the same browser. Verify a different email, complete the profile if prompted, then confirm the claim. Check the guest's seat became a member seat and the remaining allowance stayed the same. A viewer invite should ask for account sign-in and should not allow uploads.
7. Choose a favourite on one phone, then confirm the other person's selection stayed private. Create a post or scrapbook and reload while editing. The recovery copy is scoped to the account, project and site. Check the other account cannot open it. Use an entitled test account or an upgraded event for manual canvas edits. Real checkout belongs to Phase 3.

The cloud adapter retries paused uploads with the same photo ID and keeps a browser recovery copy of unsynced edits. A fresh page load needs a connection to read event membership. Avoid clearing site storage while work is pending. As with the original demo, use separate browser profiles on a shared computer.

## Validation

`npm.cmd run verify` runs the local build, standalone exports, Node checks, browser regressions and `npm.cmd run test:cloud`. The cloud browser test uses two isolated browser sessions and simulated Auth, database and R2 endpoints. It does not send emails or change your project. The database test and hosted two-phone checks above are separate.

The cloud UI leaves simulated plan changes, account switching and demo time controls in the offline build. Cloud deletion and recovery controls are deferred to the next roadmap phase. Billing, native sharing and push notifications remain later tasks.
