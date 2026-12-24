# Tuckbook progress and next steps

**Phase 1 · Task 1.4 implemented locally · Hosted verification pending**

The offline demo works and the optional cloud adapter is implemented. You have created the Cloudflare R2 bucket, configured CORS, run Supabase commands and done a test. Check the cleanup rule below, then follow the [Task 1.4 deployment guide](supabase/TASK-1.4.md). It covers the new migration, updated Edge Function, email codes, cloud build and two-phone test.

## Start here — check the Cloudflare cleanup rule

1. In Cloudflare, open **R2 Object Storage → your existing bucket → Settings → Object Lifecycle Rules**.
2. Look for an enabled rule that deletes objects with the exact prefix `pending/` after **1 day**. If it already exists, tick the first box below. Cloudflare's default rule for incomplete multipart uploads serves a different purpose.
3. If missing, select **Add rule**. Name it `Clean up temporary uploads`, set the prefix to `pending/` including the slash, and choose object deletion after **1 day**.
4. **Check the prefix before saving.** A blank prefix could delete every photo in the bucket. Published photos use `photos/` and must stay outside this rule. You do not need to create a folder.

- [ ] The one-day rule is enabled for `pending/` only.

This cleans up temporary copies and abandoned uploads. The database separately releases unused photo reservations after ten minutes. See [Cloudflare's lifecycle guide](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).

## What is already done

| Area | Status at this handover |
| --- | --- |
| Local app | Working demo with the map, events, guest uploads, private scrapbooks and posts, page editor, saved projects and JPEG exports. Open `Tuckbook.html` to use it. |
| Task 1.1 — database | Schema and row-level security migrations are in the project. The project folder has a Supabase link. Remote migration history still needs confirming. |
| Task 1.2 — pricing | Implemented and tested locally. Two free events per month, two extra monthly Pro credits, two exempt past memories, £1.99 Event Pass, £4.99/year Plus and £11.99/year Pro. Plan changes and payments are simulated. |
| Task 1.3 — storage code | The `photo-access` Edge Function and third migration are written. They handle guest PINs, five failed attempts per IP per 15 minutes, upload reservations, retries, private signed URLs and JPEG metadata removal. |
| Local tests | The last `npm.cmd run verify` passed all 25 Node tests and the browser suite. The cloud test used two isolated browser profiles with simulated services. |
| Cloudflare | You confirmed the bucket exists and CORS is configured. Keep the existing bucket and policy. |
| Supabase | You confirmed you ran the command-line steps and a test. The exact commands, test name and result were not recorded. The live dashboards were not inspected for this handover. |
| Task 1.4 — connect the app | Implemented behind `VITE_USE_CLOUD=true`. The HTML files remain local demos. The cloud build needs project settings and hosting. |

## Finish Task 1.3

Tick off anything you can confirm. **You do not need to repeat successful steps.** The [deployment guide](supabase/TASK-1.3.md) contains the full commands, example values and test setup.

### 1. Check the database

From PowerShell, run these read-only checks in the existing project folder.

```powershell
Set-Location "C:\Users\benja\OneDrive\Desktop\tuckbook"
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

- [ ] Verify the original three versions, `20261224000100` (schema), `20261224000200` (privacy rules) and `20261224000300` (photo access). The new Task 1.4 migration is `20261224000400`.
- [ ] If a version is missing, check Section 1 of the deployment guide before pushing. If tables were created manually, reconcile the history first to avoid applying the same SQL twice.

### 2. Check storage credentials and deployment

- [ ] In Cloudflare, confirm the bucket is private and you have R2 S3 credentials with **Object Read & Write** limited to this bucket. Create credentials only if needed.
- [ ] In **Supabase → Edge Functions → Secrets**, check for all five names below. Add any missing values using Section 3 of the deployment guide. Keep actual credentials out of this file, chat and frontend code.

| Secret name | What belongs there |
| --- | --- |
| `R2_ENDPOINT` | The bucket's S3 endpoint without the bucket name. EU jurisdiction uses the endpoint containing `.eu.`. |
| `R2_BUCKET` | The exact bucket name you created |
| `R2_ACCESS_KEY_ID` | R2 S3 access key ID |
| `R2_SECRET_ACCESS_KEY` | Matching R2 S3 secret access key |
| `APP_ORIGINS` | Comma-separated web origins matching CORS. Include `http://localhost:5173` for the hosted test. Remove any example domain you do not own. |

- [ ] After the fourth migration, redeploy `photo-access` from the project folder even if you previously deployed Task 1.3. Section 4 of the Task 1.3 guide includes checks for the expected HTTP 204 and 401 responses.

```powershell
npx.cmd supabase@3.8.0 functions deploy photo-access --use-api
```

### 3. Identify the test you already ran

| If you remember doing this | What it verified |
| --- | --- |
| Ran [task_1_1_rls.sql](supabase/tests/task_1_1_rls.sql) in Supabase SQL Editor | Database privacy and access rules |
| Ran [task_1_3_photo_access.sql](supabase/tests/task_1_3_photo_access.sql) in SQL Editor | PIN limits, guest access, reservations and retries inside the database |
| Ran `node supabase/tests/hosted-photo.mjs` with a project reference, test invite code and PIN | A browser used the deployed function and real R2 bucket. The success message starts with “Hosted guest upload, last-slot race, retry and download denial passed.” |

- [ ] Both SQL tests completed without errors on the test project. Each rolls back its changes.
- [ ] The hosted upload test passed. If you only used SQL Editor, follow Section 5 of the [deployment guide](supabase/TASK-1.3.md) to run this separate test on a disposable event. Confirm one photo row and two published files, the image and thumbnail.
- [ ] Check that a member can retrieve a JPEG and an unrelated account gets HTTP 403. The hosted guest test checks guest download denial separately.

## Finish Task 1.4 on the hosted project

- [ ] Run [the rollback-only database test](supabase/tests/task_1_4_cloud.sql) on the development project.
- [ ] Configure both email templates and the three public environment values in the [cloud guide](supabase/TASK-1.4.md). Try `npm.cmd run dev:cloud`.
- [ ] Build with `npm.cmd run build:cloud` and use the `dist-cloud` output.
- [ ] Host the web app over HTTPS. Add its exact origin to both R2 CORS and `APP_ORIGINS`.
- [ ] Test on two phones. One person creates an event and the other uploads a photo. Both see the shared photo. Each person's favourites, exclusions, posts and scrapbooks stay private, including from the host.
- [ ] Check the guest can claim uploads without using an extra seat. Interrupt and retry one upload and recover a draft after a reload.

## Later work

| Phase | Remaining work |
| --- | --- |
| 2 — Private beta | Admin and moderation tools, preset publishing, feedback, usage and costs, Recently Deleted, onboarding and upload improvements |
| 3 — Payments and retention | Stripe checkout and subscriptions, PDF export, expiry emails and automatic five-year event deletion |
| 4 — iOS and Android | Connect the existing Expo shell, test on physical devices, add native purchases, deep links and notifications |

The [technical roadmap](ROADMAP-CODEX.md) contains the full task list. Stripe and mobile store setup can wait while you finish Phase 1.
