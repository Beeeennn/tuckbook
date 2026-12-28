# Task 1.3 deployment and testing

Use a development Supabase project and a dedicated private bucket first. The single `photo-access` Edge Function handles guest PINs, upload reservations, completion, cancellation and viewing. Task 1.4 will connect the app to it. The existing HTML demo continues to work locally.

## 1. Check the database

Run PowerShell in the project folder. These commands use Supabase CLI 3.8.0, the version found in this workspace. Sign in if prompted. Find your project reference in the Supabase dashboard URL. Run the link command only if the folder is unlinked or points to another project.

```powershell
Set-Location "C:\Users\benja\OneDrive\Desktop\snapestry"
npx.cmd supabase@3.8.0 login
npx.cmd supabase@3.8.0 link --project-ref YOUR_PROJECT_REF
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

On a new project, expect the two Task 1.1 migrations followed by `20261224000300_photo_access.sql`. If Task 1.1 is already recorded, expect just the last file. If you previously created tables manually in SQL Editor and migration history is blank, stop and reconcile that history first. Avoid applying the schema twice. Confirm the dry run lists only expected migrations, then run

```powershell
npx.cmd supabase@3.8.0 db push --remote
```

In Supabase SQL Editor, run the entire contents of [the RLS test](tests/task_1_1_rls.sql) and then [the photo access test](tests/task_1_3_photo_access.sql) separately on the test project. Each rolls back. Expect no errors. The new test covers the sixth PIN attempt, the rolling window, repeated guest admission, exclusions from downloads, quotas, stale attempts, cancellation and idempotent completion. The migration expects Supabase's pgcrypto functions in `extensions`. Keep `snapestry_private` out of exposed API schemas.

## 2. Create private storage

1. In Cloudflare, open **R2 Object Storage → Overview**. Create a private bucket such as `snapestry-photos`. If you need EU jurisdiction, select it at creation. Keep the public development URL and public custom domains disabled.
2. Under **Manage API Tokens**, create an R2 token with **Object Read & Write** access limited to that bucket. Save the **Access Key ID** and **Secret Access Key** in your password manager. Use the S3 credentials, separate from the general Cloudflare API token.
3. In the bucket's **Settings → Object Lifecycle Rules**, add a rule to delete objects after **1 day** with the exact prefix **`pending/`**. Check the prefix before enabling it. An empty prefix would delete published photos too. Temporary uploads are private and expire under this rule even when a user goes offline. Published objects live under `photos/`.
4. Under **Settings → CORS Policy**, paste the JSON in [r2-cors.json](r2-cors.json). Replace the example HTTPS origin with your real web origin or remove it until you have one. Use exact origins with protocol and port, no paths or trailing slashes. Remove localhost from production. Save the policy.

See [Cloudflare access keys and jurisdiction endpoints](https://developers.cloudflare.com/r2/api/tokens/), [bucket CORS](https://developers.cloudflare.com/r2/buckets/cors/) and [object lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).

## 3. Configure Edge Function secrets

In the **Supabase Dashboard → Edge Functions → Secrets** for the same project, add these five values. The dashboard keeps keys out of PowerShell history and the OneDrive workspace.

| Secret | Value |
| --- | --- |
| `R2_ENDPOINT` | `https://YOUR_ACCOUNT_ID.eu.r2.cloudflarestorage.com` for EU jurisdiction, or `https://YOUR_ACCOUNT_ID.r2.cloudflarestorage.com` for default jurisdiction. Use the 32-character Cloudflare account ID and omit the bucket name. |
| `R2_BUCKET` | `snapestry-photos` or the actual private bucket name |
| `R2_ACCESS_KEY_ID` | The R2 S3 Access Key ID |
| `R2_SECRET_ACCESS_KEY` | The R2 S3 Secret Access Key |
| `APP_ORIGINS` | Exactly the same origins as the bucket, comma-separated, e.g. `http://localhost:5173,https://app.example.com` |

Supabase supplies the project URL and default publishable and secret keys, with support for the legacy anon and service role keys. Never put secret keys or R2 credentials in client code, `VITE_*`, screenshots or messages. See [Supabase secrets](https://supabase.com/docs/guides/functions/secrets).

## 4. Deploy only this function

```powershell
npx.cmd supabase@3.8.0 functions deploy photo-access --use-api
```

The repository's `supabase/config.jsonc` sets `verify_jwt: false` for **photo-access** only. This allows unauthenticated PIN exchange. The handler verifies account bearer tokens with Supabase Auth, checks guest tokens against the database and rejects mixed credentials. Keep all other functions' authentication settings unchanged. The API bundler runs without local Docker. See [deployment](https://supabase.com/docs/guides/functions/deploy) and [function authentication](https://supabase.com/docs/guides/functions/auth).

With the Supabase function URL from the dashboard, run the following in PowerShell. The second command should show the allowed origin and HTTP 204. The third should return HTTP 401 and `invalid_session` without storage URLs.

```powershell
$functionUrl = "https://YOUR_PROJECT_REF.supabase.co/functions/v1/photo-access"
curl.exe -i -X OPTIONS $functionUrl -H "Origin: http://localhost:5173" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type,x-guest-token"
'{"action":"get","eventId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","photoId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","variant":"full"}' | curl.exe -i $functionUrl -H "Content-Type: application/json" --data-binary "@-"
```

## 5. Test the hosted upload

Use a **disposable test project**. Run this in SQL Editor once to make an isolated one-photo event. Save the resulting event ID and private invite code. Choose a different four-digit test PIN if needed.

```sql
insert into public.events(title,event_date,country_code,location_city,latitude,longitude,
  pin_hash,cap_mode,photo_limit)
values ('R2 access test',current_date,'GB','York',54,-1,
  extensions.crypt('2846',extensions.gen_salt('bf',10)),'overall',1)
returning id,upload_invite;
```

From the project folder, run the [hosted smoke test](tests/hosted-photo.mjs). It uses the installed Playwright browser and a local page origin to exercise real CORS, a guest PIN, two concurrent requests competing for one slot, both direct uploads, repeated completion and denial of guest downloads. It creates one small synthetic test image and thumbnail. It does not print signed URLs. Use the test project's public reference, invite code and PIN only. No R2 secret or Supabase service key is needed.

```powershell
node supabase/tests/hosted-photo.mjs YOUR_PROJECT_REF YOUR_TEST_INVITE_CODE 2846
```

Check the row in `public.photos` and both files under `photos/<event-id>/`. To check member viewing, add a test user with a corresponding `public.users` profile as a viewer in `event_members`. Use that user's access token and the `get` request below. A GET using the returned URL should load a JPEG. Verify another account outside the event receives 403. Remove the temporary event and its two R2 prefixes by the exact event ID when finished. SQL deletion alone does not delete R2 objects.

A guest request that returns `no_trusted_ip` means the function did not receive a single trusted Cloudflare client address. Use the managed gateway and verify that it overwrites `CF-Connecting-IP` before enabling guest access. Never accept a browser-supplied IP or substitute the first forwarded address. The limiter serializes checks per IP and rejects the sixth attempt following five failures within 15 minutes, across all invite codes. Old failure records are pruned on subsequent PIN checks.

## API contract for the next task

Send JSON via POST. Use either `Authorization: Bearer <user access token>` or `x-guest-token`, never both. For a guest, generate 32 cryptographically random bytes in the browser, encode as 64 lowercase hex characters and keep that secret for the same event across retries. Send it with the initial PIN exchange and all later guest uploads. Use plain fetch for guests so an SDK cannot insert a second bearer token. The database stores only its SHA-256 digest. The contributor invite UUID is private. Event IDs alone do not authorize guest admission.

| Action | Other JSON fields | Behaviour |
| --- | --- | --- |
| `guest` | `inviteCode`, `pin` as four characters, `name` | Returns only `eventId`. Same token reuses a seat. |
| `reserve` | `eventId`, stable `photoId`, `bytes`, `thumbBytes` | A ten-minute reservation with an `attempt` UUID, two PUT URLs (`full`, `thumb`) valid up to 120 seconds and required headers, or `state: complete` on replay. |
| `complete` | `eventId`, `photoId`, `attempt` | Checks both staged JPEGs, removes metadata and publishes a single row. Only the server can write published keys. |
| `cancel` | `eventId`, `photoId`, `attempt` | Releases an abandoned attempt. Expired holds stop counting on the next slot operation. |
| `get` | `eventId`, `photoId`, `variant` of `full` or `thumb` | Members only. A private GET URL lasts 60 seconds. Blocked and reported photos are filtered. |

Upload the exact JPEG blobs returned by the client compression step. Maxima are 4 MiB and 2048 px for the image, 512 KiB and 300 px for its thumbnail. Supply the returned headers, including `If-None-Match: *`. The browser generates the signed Content-Length from the blob. Never add a Supabase token to an R2 request. On a lost response, reserve the **same** ID and sizes. A 412 on a repeated PUT means that object already exists. Complete the pair. A stale attempt needs a fresh reservation. A missing object can be retried. Cancel when abandoning an upload.

Anyone holding a signed URL can use it until expiry. Keep URLs out of logs. R2 and Postgres do not share a transaction. A failure after a private final write but before the SQL commit can leave an unreferenced object. Retry completion with the same attempt first. Before removing orphans, compare published keys against the database and exclude live reservations. Automatic cleanup of published objects is separate from the pending lifecycle rule.
