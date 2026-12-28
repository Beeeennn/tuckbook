# Snapestry status and release checklist

**25 December 2026 · Phase 1 implemented locally · Hosted checks outstanding**

Start with the [roadmap](ROADMAP.md) for the next task and the [product specification](scrapbooking-app-v1-specification.md) for behaviour and prices. The original briefs, handovers and reference images are in `instructions/completed/` in the local workspace. Some archive files describe earlier plans. Open work from those files is in the roadmap or the checklist below.

## What is confirmed

| Area | Evidence |
| --- | --- |
| Code | Local commit `a01aaa0` includes [migration 008](../supabase/migrations/20261225000800_plan_foundations.sql), the [photo-access service](../supabase/functions/photo-access/handler.ts) and [cloud entitlements](../src/lib/entitlements.ts). |
| Local checks | The last Phase 1 run of `npm.cmd run verify` passed 38 unit tests and the browser suites. The cloud browser tests used simulated services with pre-beta enabled and disabled. `npm.cmd run build:cloud` passed with a bundle-size warning. |
| Hosting | The bucket and CORS setup were reported complete. Supabase commands and a test were reported, without a full migration or test record. The running function, database version, deployed website and two-phone result still need confirmation. |

## Finish Phase 1

**Check what is live before changing anything.** Record versions and test results here. Skip steps already confirmed. Keep credentials and private invite links out of these notes.

### 1. Check storage and configuration

- [ ] Verify that the R2 bucket is private. Check for a one-day object deletion rule scoped **only to `pending/`**. A blank prefix could delete published photos. The incomplete multipart upload rule covers a different case.
- [ ] Match the exact website origin in R2 CORS and `APP_ORIGINS`. Check the Supabase Auth site URL and both new and returning user templates for six-digit email codes.
- [ ] Verify the Edge Function secrets for the R2 endpoint, bucket and S3 credentials, plus `CLAIM_CODE_SECRET`, `MEDIA_CLEANUP_SECRET` and `PRE_BETA`. See [R2 setup](../supabase/TASK-1.3.md) and [Auth setup](../supabase/TASK-1.4.md) for setup details.
- [ ] Check the two Vault entries `snapestry_photo_access_url` and `snapestry_media_cleanup` and the existing cleanup job described in [Keepsakes](../supabase/KEEPSAKES.md). This job processes removed references. Scheduled event expiry is separate Phase 3 work.

### 2. Verify the backend before the website

Use [the Phase 1 rollout guide](../supabase/PLAN-FOUNDATIONS.md) for the current deployment order. From the repository root, inspect the linked project first.

```powershell
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

- [ ] Confirm the project and reconcile any missing earlier migrations. If versions 001–007 are present, expect only `20261225000800` to be pending. Back up live data before applying changes.
- [ ] Confirm the current `photo-access` function is deployed before applying 008. It supplies the sanitized JPEG byte length. Follow the guide if both are pending.
- [ ] In the development Supabase SQL Editor, run [the new rollback test](../supabase/tests/plan_foundations.sql) and the other [SQL regression scripts](../supabase/tests/) separately. Record any failures. These tests were not run locally.
- [ ] Check for old photos with missing sizes. Follow the guide’s one-time R2 measurement procedure if needed. Totals remain incomplete until the missing sizes are recorded.
- [ ] Verify the Cloudflare Workers deployment includes `a01aaa0` or a later commit containing it. Confirm the build uses `npm run build:cloud`, serves `dist-cloud` and accepts direct visits to `/e/<token>`. Use the four public settings in [cloud.env.example](../cloud.env.example). Match `VITE_PRE_BETA` with the server’s `PRE_BETA`.

### 3. Test two phones over HTTPS

Use disposable photos and two different accounts. The [two-phone walkthrough](../supabase/TASK-1.4.md) covers the individual screens.

- [ ] A creates an event. B scans its contributor QR without signing in or entering a PIN. B uploads two photos, interrupts one and retries. A sees each photo once. B can delete their own upload and cannot browse the gallery as a guest.
- [ ] B signs in on the same browser and claims the remaining upload. Check the seat and remaining allowance. In a separate guest session, test a cross-device claim and reject reuse of its code.
- [ ] Test an eight-digit join, repeat join, a viewer link with PIN, a paused contributor link, regenerated credentials and a full roster.
- [ ] Choose different favourites, exclusions and pin photos. Save different books and posts, reload and export. Confirm neither person, including the host, can access the other’s private work. Verify draft recovery and map pin placement.
- [ ] Test a snapshot after a live deletion and after leaving. Open the downloaded ZIP. Check progress, cancellation and a large event on a phone.
- [ ] In a separate development build with both preview flags off, check the two active Free slots, watermark on mixed projects, free editing, single saves and restricted ZIP and snapshot actions.

**Record the result** with the date, site revision, database version, function deployment, device/browser pair and any issues. Move to [Task 2.1](ROADMAP.md#task-21-admin-and-moderation) once the hosted checks pass.

## Run locally

Use `npm.cmd run dev:cloud` with the public cloud settings for the connected client. Use `Snapestry.html` or `Snapestry-Demo.htm` for sample data and simulated plans. These files run offline. Their demo accounts, purchase controls and invitation links cannot verify hosted behaviour.
