# Deploy the Phase 1 plans and retention rules

Start with the linked development project. The offline demo keeps its simulated plans. This release does not take payments or schedule expiry jobs.

## 1. Review the changes

From the repository root in PowerShell, run

```powershell
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

If the database already has migrations 001 through 007, the only new migration should be [20261225000800_plan_foundations.sql](migrations/20261225000800_plan_foundations.sql). If earlier migrations are pending, review [the previous setup](KEEPSAKES.md) first. Confirm the linked project and take a backup before changing live data.

## 2. Deploy the function and migration together

Choose a quiet time. Deploy the function first so it supplies the exact sanitized JPEG size required by migration 008. The older database ignores the new size argument at completion. Until both are deployed, avoid new uploads and ZIP downloads.

1. In Supabase Edge Function secrets set `PRE_BETA=true` for the beta. Keep your R2 credentials, `APP_ORIGINS`, `CLAIM_CODE_SECRET` and `MEDIA_CLEANUP_SECRET` as configured. The storage bucket stays private.
2. Run these commands, checking that each succeeds before continuing.

```powershell
npx.cmd supabase@3.8.0 functions deploy photo-access --use-api
npx.cmd supabase@3.8.0 db push --remote
```

3. In the development project's SQL Editor run [plan_foundations.sql](tests/plan_foundations.sql) as one script. It uses temporary accounts, tests the database rules, then rolls back. Run the other [SQL regression scripts](tests/) separately. They also end in a rollback.
4. Confirm that both the website and the Edge Function use the same beta setting. Only the server flag can waive the Free slot cap or grant beta snapshot and bulk access on the server.

## 3. Measure older photos once

New uploads record the stored display JPEG length after metadata removal. Thumbnails do not count. Older images have no recorded size, so totals exclude them until measured. In SQL Editor check

```sql
select count(*) as photos_to_measure from public.photos where byte_size is null;
```

Skip this step if the count is zero. Otherwise, use the existing Vault entries and pg_net from [the earlier setup](KEEPSAKES.md). In SQL Editor run the following request once. It reads metadata for up to 20 existing objects. It never downloads, copies or deletes a JPEG.

```sql
select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='snapestry_photo_access_url'),
  headers := jsonb_build_object('Content-Type','application/json','x-cleanup-token',
    (select decrypted_secret from vault.decrypted_secrets where name='snapestry_media_cleanup')),
  body := jsonb_build_object('action','measure','after',null),
  timeout_milliseconds := 60000
) as request_id;
```

After the request commits, use the returned request number in place of `123` in a separate query.

```sql
select status_code, content, error_msg from net._http_response where id=123;
```

Expect HTTP 200 and counts for `measured` and `failed`. When `next` contains a UUID, replace the null in `'after',null` with that quoted UUID and repeat until `next` is null. Recheck the count. Missing or inaccessible objects stay unmeasured. Check the R2 keys and credentials privately, then retry from the beginning. Re-running skips measured photos.

## 4. Publish the cloud client

Set `VITE_PRE_BETA=true` in the Cloudflare build environment for beta. Keep the existing cloud build command `npm run build:cloud` and output folder `dist-cloud`. Deploy the updated site after the backend succeeds. When leaving beta, change both beta flags to false and rebuild the website.

Verify a new event, a QR guest upload, an invitation sign-in, a private snapshot, a ZIP and a saved project. Check an existing event for unchanged photos and its retained expiry. In a non-beta development build, verify that a Free member can edit and save while a mixed Free/paid project shows the watermark note.

## Rules used in this release

- Free allows 30 photos and six uploaders including the host. Two unexpired, non-archived Free events per creator are allowed outside beta, including past memories. Closed events still count. Trip allows 150 photos and 12 uploaders. Big Event and Snapestry+ events allow 500 photos and unlimited uploaders.
- New Free, Trip and Big Event or Snapestry+ events last two, five and ten years respectively, with 90 days of grace. Paid upgrades extend from the upgrade date and never shorten existing retention. Older passes map to Big Event, credit events to Snapestry+ and legacy Pro accounts to Snapestry+ with their recorded end date.
- Snapshots hold references to the original objects. They last through the later of the parent expiry and the owner's active Plus period. Renewals extend live snapshots. Older snapshots already missing a parent retain access indefinitely because their original expiry cannot be determined.
- A real active Plus subscription provides one non-rolling upgrade per UTC month. Preview access grants no billable credits. The account view resets usage at the UTC month boundary and the next creation or upgrade persists the new month under a row lock.
- Both invite links share 30 email-code requests per event per rolling 15 minutes. Ordinary QR uploads send no email. Direct account sign-in remains subject to Supabase Auth limits.
