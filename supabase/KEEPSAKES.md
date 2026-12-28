# Deploy event codes, the new map picker and private snapshots

> For the current release, follow [Phase 1 deployment](PLAN-FOUNDATIONS.md) for migration 008 and the Edge Function deployment order. The steps below describe the earlier release through migration 007.

Use the existing linked development project first. Keep the live website on its current version until the database and Edge Function are ready. The offline HTML demo keeps its old invitations.

## 1. Review the migration history

From the repository root in PowerShell run

```powershell
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

If migrations through `20261224000500` are already recorded, expect exactly these additions.

- [20261224000600_event_codes.sql](migrations/20261224000600_event_codes.sql) assigns every existing event a unique eight-digit code. It adds PIN-free contributor previews, link pausing and throttled account joins.
- [20261224000700_snapshots.sql](migrations/20261224000700_snapshots.sql) adds private frozen copies, project access, upload checks against paused or regenerated links, protected photo reads and a storage cleanup queue.

If earlier migrations are pending, review [the cloud setup guide](TASK-1.4.md) and confirm the linked project. Apply the reviewed migrations together.

```powershell
npx.cmd supabase@3.8.0 db push --remote
```

Run [event_codes_snapshots.sql](tests/event_codes_snapshots.sql) as one script in the development project's SQL Editor. It uses temporary test accounts and rolls back. Run [guest_claim_codes.sql](tests/guest_claim_codes.sql), [task_1_4_cloud.sql](tests/task_1_4_cloud.sql) and [task_1_3_photo_access.sql](tests/task_1_3_photo_access.sql) separately for regression coverage.

## 2. Configure authentication and the Edge Function

1. Set the Supabase Auth email OTP length to **6 digits**. Both sign-up confirmation and returning-user templates must include `{{ .Token }}`. Test both flows.
2. Keep the existing R2 credentials, allowed origins, claim-code secret and pre-beta settings. Keep the bucket private. The website uses the existing signed GET and PUT requests. Only the server deletes objects.
3. Generate a separate random secret of at least 32 bytes with a password manager. Save it as **MEDIA_CLEANUP_SECRET** under Edge Functions secrets. Keep it out of source control, chat and Vite settings.
4. Deploy the updated function with the command below. Keep the repository's guest-compatible JWT setting. The function checks the signed-in user's token for account actions.

```powershell
npx.cmd supabase@3.8.0 functions deploy photo-access --use-api
```

## 3. Schedule reference-aware R2 cleanup

A live deletion removes the event photo immediately. A snapshot retains its existing full-size object and thumbnail. Deleting an event or closing a snapshot owner's account also puts the affected keys in a private cleanup queue. A cleanup run processes up to ten unreferenced pairs. A failed delete stays queued for retry. Until the schedule is active, orphaned files from cascades or failed deletion requests can remain in R2.

1. Enable Cron (`pg_cron`) and `pg_net` in the project. In Supabase Vault create `snapestry_media_cleanup` with the same random value as `MEDIA_CLEANUP_SECRET`.
2. In Vault create `snapestry_photo_access_url` with the complete project endpoint `https://YOUR_PROJECT_REF.supabase.co/functions/v1/photo-access` using your actual project reference.
3. Run [schedule_media_cleanup.sql](schedule_media_cleanup.sql) once as the project database administrator. The job checks every five minutes and makes a request only when there is unreferenced work. Keep Vault and the private schema restricted to trusted administrators.
4. On a disposable event, delete a photo after saving a snapshot. Verify that you can open the snapshot after reloading. Test a deletion without a snapshot and check that the queue clears for that object. Inspect Cron history and the function logs if work remains.

Keep the one-day R2 lifecycle rule limited to `pending/`. A blanket expiry rule on `photos/` would break snapshots.

## 4. Publish and test

Run `npm.cmd run build:cloud` locally. Deploy the updated Workers build with the existing public build variables and Wrangler routing. There are no additional frontend secrets.

- Scan a contributor QR in an unsigned browser. The uploader should open without a name or PIN. A seat is assigned on the first upload. Confirm pausing and regenerating that link stop guest uploads. Viewer invitations still require a verified account and viewer PIN.
- Use **Join with event code** with a second account. Verify that joining twice takes one seat. Regenerate the code in **Invite** and check that the old one fails. Five failed attempts in 15 minutes block further attempts from that account or IP during the rolling window. The separate `SNAPESTRY-XXXX-XXXX` code in Settings claims a guest's photos.
- Check location permissions on an HTTPS phone, try a postcode and select a result, then press and hold the home map. A dropped pin stores its exact position. The nearby label comes from the bundled atlas and can be approximate. Only a manual address search sends search fields to Photon.
- Save a private snapshot and compare it to the live event after adding and deleting photos. It should remain in **Saved Snapshots** after leaving. Check a second member cannot see your copy. Snapshot layouts and drafts are private.
- Download photos over mobile data and test cancellation. ZIP files contain up to 50 photos each, fetched four at a time. Allow multiple downloads for larger events. The existing full-resolution entitlement applies.
