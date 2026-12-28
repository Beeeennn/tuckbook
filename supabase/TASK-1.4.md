# Task 1.4 — connect Snapestry to Supabase

The cloud adapter is opt-in. Opening `Snapestry.html` or `Snapestry-Demo.htm` still runs the offline demo. The cloud version starts with your verified account and its own data. Demo photos, sample users and simulated purchases stay local.

## 1. Check the existing setup

Use a development Supabase project and your private R2 bucket. If you already set up CORS, keep that policy. Confirm the [Task 1.3 settings](TASK-1.3.md) for the `pending/` one-day lifecycle rule, bucket-scoped S3 keys and five Supabase Edge Function secrets. Check the prefix carefully before saving any deletion rule. Published images use `photos/`.

Use PowerShell in the project folder. These examples use the Supabase CLI version found in this workspace. If necessary, sign in with `npx.cmd supabase@3.8.0 login` and link the intended project with `npx.cmd supabase@3.8.0 link --project-ref YOUR_PROJECT_REF`.

```powershell
Set-Location "C:\Users\benja\OneDrive\Desktop\snapestry"
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

The first three migrations cover the schema, privacy policies and photo reservations. The fourth adds the [cloud adapter](migrations/20261224000400_cloud_adapter.sql), the fifth adds [guest claims](migrations/20261224000500_guest_claims.sql) and the sixth and seventh add event codes and snapshots. Follow the [current deployment guide](KEEPSAKES.md) for the latest migrations and cleanup job. Reconcile any manually applied SQL before pushing.

## 2. Apply the migrations and update the function

Before deploying the changed function, open **Supabase > Edge Functions > Secrets** and set these in addition to the Task 1.3 secrets.

- Set `PRE_BETA=true` to allow Plus scrapbook styling during testing.
- Set `CLAIM_CODE_SECRET` to a stable, randomly generated secret of at least 32 bytes from your password manager. Keep it server-side. Without it the function uses the service key. Changing the effective key invalidates outstanding manual codes. Same-browser claims use a separate token.

Once the dry run matches the intended project and migrations, run

```powershell
npx.cmd supabase@3.8.0 db push --remote
npx.cmd supabase@3.8.0 functions deploy photo-access --use-api
```

**Redeploy before releasing the new website.** The same function now verifies membership changes, guest status and photo claims. Its per-function JWT setting permits PIN-free contributor links. Member operations require a verified Supabase account token. Keep `snapestry_private` outside the exposed Data API schemas.

In the test project's SQL Editor run [the Task 1.4 test](tests/task_1_4_cloud.sql) as a single script. It rolls back after checking limits, different roles, guest claims, revoked access, private drafts and host isolation. Run [guest_claim_codes.sql](tests/guest_claim_codes.sql) separately. It rolls back after checking one-time redemption, seat and photo ownership, caps, deletion and the five-failure limit. If you have not run the [Task 1.1](tests/task_1_1_rls.sql) or [Task 1.3](tests/task_1_3_photo_access.sql) tests yet, run those separately too.

## 3. Set up email codes

Enable email sign-in and new signups in Supabase Authentication. Set email OTP length to six digits. In the email templates, set both **Magic Link or OTP** and **Confirm signup** to include the code. Use **Your Snapestry sign-in code** as the subject and **Snapestry** as the sender name where configured. An example template body is

```html
<p>Your Snapestry sign-in code is <strong>{{ .Token }}</strong>.</p>
<p>Enter it in the same browser where you requested it.</p>
```

The default mail service restricts delivery to project team addresses. Configure custom SMTP before inviting testers outside your team. See [Supabase email codes](https://supabase.com/docs/guides/auth/auth-email-passwordless) and [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp).

## 4. Run the cloud version locally

If you have no local file yet, copy [cloud.env.example](../cloud.env.example) to `.env.cloud.local` in the project root. Replace the two placeholders using your Supabase project URL and **publishable** key. Keep the first line enabled.

```dotenv
VITE_USE_CLOUD=true
VITE_PRE_BETA=true
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

To end pre-beta, set `VITE_PRE_BETA=false` in the local and hosted build environments, set the function secret `PRE_BETA=false` and rebuild the site. Both flags default to off. Pre-beta grants Plus editing and export access without changing subscriptions, event caps or Pro credits.

Only public configuration belongs here. [Vite embeds these values in the website](https://vite.dev/guide/env-and-mode). R2 credentials, Supabase secret keys and service role keys belong only on the server.

Run `npm.cmd run dev:cloud` and open `http://localhost:5173`. The new QR dependency is installed in this workspace. On a fresh checkout, run `npm.cmd install` first. Allow this exact origin in both R2 CORS and the Edge Function secret `APP_ORIGINS`. Restart Vite after changing the environment file.

## 5. Host the site for a two-phone test

1. Set the four public variables above in **Cloudflare Workers Builds**. Leave the R2 and Supabase server secrets in Supabase. Keep the build command `npm.cmd run build:cloud` on Windows or `npm run build:cloud` on Linux.
2. Deploy the new build after applying the migration and updating the function. The existing [Wrangler configuration](../wrangler.jsonc) serves **dist-cloud** with a single-page fallback for `/e/*` invitations. Test a direct visit and refresh on a phone.
3. Add the exact HTTPS origin to R2 CORS and the comma-separated `APP_ORIGINS` secret. Update the Supabase Auth site URL to your hosted site. Use the hosted address when generating QR codes. A phone scanning a localhost invitation will look for a server on that phone.
4. On phone A, sign in by email, create an event and open **Invite**. Leave that tab open. The viewer PIN is visible in the tab that created or regenerated it. The database stores a hash. If the original tab is gone, regenerate the PIN before sharing.
5. On phone B, scan the contributor QR and upload a photo directly. Interrupt a second upload and retry. Confirm the first phone sees one copy of each photo. Visible tabs refresh about every ten seconds. A guest can see their upload count without browsing other photos.
6. On B, copy the code shown after upload, delete one of your own photos and confirm it disappears on A. Leave at least one upload. Select **Sign in & claim photos**, verify a different email and complete the profile if prompted. The claim runs automatically. Confirm the guest seat converts once and its remaining allowance stays the same. The copied code should now be invalid.
7. For a separate guest in another browser profile, upload a photo and copy the new code. On a signed-in phone open **Settings > Have a guest claim code?**, paste it and select **Claim photos**. Verify ownership and check that retrying the same code fails. The host should be able to delete a guest photo. A viewer invite should require account sign-in and give no upload rights.
8. Choose a favourite on one phone and check the other person's selection stayed private. With pre-beta enabled, use a Free account to edit and save a post and a scrapbook. Reload during an edit to check recovery. Check the other account cannot open the drafts.

The cloud adapter retries paused uploads with the same photo ID and keeps a browser recovery copy of unsynced edits. A fresh page load needs a connection to read event membership. Avoid clearing site storage while work is pending. As with the original demo, use separate browser profiles on a shared computer.

## Validation

`npm.cmd run verify` runs the local build, standalone exports, Node checks, browser regressions and `npm.cmd run test:cloud`. The cloud browser test uses isolated browser sessions and simulated Auth, database and R2 endpoints. It does not send emails or change your project. The database test and hosted two-phone checks above are separate.

The cloud UI leaves simulated plan changes, account switching and demo time controls in the offline build. Live deletion removes the shared photo from the event. Private snapshots keep their references. Recently Deleted and account recovery controls remain future work. Billing, native sharing and push notifications remain later tasks.
