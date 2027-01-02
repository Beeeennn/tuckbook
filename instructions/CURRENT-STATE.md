# Snapestry status and release checklist

**31 December 2026 · Free-only app launch · Hosted acceptance still outstanding**

Use the [roadmap](ROADMAP.md) and [shared context](PROJECT-CONTEXT.md) for v1 scope. Paid features in the [specification](scrapbooking-app-v1-specification.md) are deferred. Keep the full web prototype off the public domain. The original briefs, handovers and reference images are in `instructions/completed/` in the local workspace. Some archive files describe earlier plans. Open work from those files is in the roadmap or the checklist below.

## Repeatable releases · 31 December 2026

- **SnapestryDev** uses the checked-in npm lockfile and Node 22.24.0 for CI. Use `npm.cmd ci` in a clean full clone. [Vite 7.3](https://vite.dev/releases) retains the existing Rollup build setup. PGlite and Wrangler are locked development tools. The Miniflare override pins `ws` to 8.23.4. Remove it once the locked upstream package supplies a patched version.
- **Snapestry** remains on Expo SDK 58. Overrides under `react-native-svg` and `@expo/fingerprint` select `css-select` 7.0.0 and `minimatch` 11.0.31. These are outside their parents’ declared major ranges. Recheck on every SDK upgrade. App tests exercise selector and matching behaviour. Check ink, icons and maps on devices before release.
- **Local checks** — npm reported zero findings for each final lockfile on 31 December. A clean web install, `npm.cmd run test:sql` (10 regressions on each path), `npm.cmd run verify` (43 web and Edge tests plus browser checks), `npm.cmd run build:cloud` and `npm.cmd run check:worker` passed with fixture settings. The prototype retains a chunk size warning. Wrangler packaged the isolated production output without publishing and tested guest, staff, public, asset and 404 routes on loopback. Mobile passed the install dry run, 28 tests, Expo dependency check, typecheck, lint and Android/iOS JS exports.
- **Automation** — [Release checks](../.github/workflows/release-checks.yml) run on pull requests or manual dispatch. The workflow uses fixture settings, read-only repository access and local services. Its commands passed locally. A hosted GitHub Actions run is still unverified. No site, database or app release occurred.

## Priority audit fixes · 31 December 2026 · Local only

**Release order for the existing 012 project**

1. In SnapestryDev check the intended target and backup, then run `npx.cmd supabase@3.8.0 migration list --remote` and `npx.cmd supabase@3.8.0 db push --remote --dry-run`. Expect only `20261231001300_scrapbook_saves.sql`. Stop on any other pending version or target. Leave 001–012, existing Vault entries, scheduled job and R2 bucket alone.
2. After reviewing the dry run, use `npx.cmd supabase@3.8.0 db push --remote` on the intended project. Confirm the migration list through 013. Rehearse [the save regression](../supabase/tests/scrapbook_saves.sql) on disposable data. Keep both existing RPC aliases. The current `photo-access` function forwards the commands unchanged, so this patch needs no new Edge deployment.
3. Update the Expo app and any private prototype clients together after 013. Old clients can initialise an empty record but their next whole-book write will conflict. Preserve unsaved edits before switching builds. Refresh open sessions. The new command fails closed on the prior backend.
4. For Cloudflare build only `npm.cmd run build:production` and check `npm.cmd run test:production` before the existing domain and release gates. Both Wrangler files use `dist-production/`. Check connected builds for overrides. Keep the full prototype local.

**Save contract** — Use authenticated `POST /functions/v1/photo-access` with `{"action":"member","command":{...}}`. Read `events[].book.revision` through `snapestry_view`. Keep the open editor’s revision until a successful save.

- `{"type":"saveBook","event":"<event or snapshot UUID>","baseRevision":"<revision or empty string>","book":{...}}` returns `{"revision":"<new UUID>"}`. Existing nonempty books get revisions in 013. A stale write, including after deletion, returns HTTP 409 `book_conflict`. Keep the draft for export. Never retry with a newer revision automatically.
- `{"type":"photoPreference","event":"<UUID>","id":"<photo UUID>","text":"fav","value":"on"}` returns `{}`. Use `fav`, `excluded` or `scrollExcluded` and explicit `on` or `off`. Refresh the library after saving. These changes preserve pages, revision, pin and post. A separate post draft still uses the existing independent write.
- The mobile editor rounds ink to tenths of a design unit and checks the entire UTF-8 request against 524,288 bytes. HTTP 413 `too_large` requires reducing the design. Local recovery uses app storage for account, event and project kind, including private text and photo references. It clears after save, discard, local scrapbook deletion or sign-out. Export first if the local backup warning appears. Device JPEGs stay independent.
- Approximate location uses rounded coordinates and a known locality or a generic area. Exact venue, street and postcode are omitted from the shared location. This applies to new selections. Existing event details and terms sent to a search provider are unchanged.

**Read-only hosted check** — On 31 December the linked migration list matched through 012. The dry run selected only `20261231001300_scrapbook_saves.sql`. Nothing was applied. Recheck if the target or pending files change.

**Local evidence** — Both simulated SQL paths passed all ten rollback scripts, including the old-client overwrite and frozen snapshots. All 43 web and Edge tests and 26 mobile tests passed. Expo typecheck, lint and Android and iOS bundle exports passed without an emulator. `npm.cmd run verify` and `npm.cmd run build:cloud` passed in an isolated copy, including browser, offline, production and mock-cloud checks. The cloud build retains its chunk size warning. See [fresh database instructions](../supabase/README.md) before any clean install.

**Still unverified** — No hosted change or physical-device test in this pass. On two devices with the same account, save a titled page in A, change all three preferences in stale B and reopen. Confirm stale design saves conflict after an edit and after deletion. Interrupt a drawing-heavy edit, restart and recover or export. Check that signing out removes recovery. Verify approximate postcode and venue previews against what a second account sees. Recheck public HTTPS, origins and direct admin access before inviting external testers.

## Permanent scrapbook copies · Local implementation, 30 December 2026

Use **My scrapbook → Save a permanent copy → Save to photo library** or the editor’s **Export** action. Each page becomes a separate watermarked 4:5 JPEG with a 1080 × 1350 target. Choosing **Save** in the editor still stores an editable layout. Device copies are independent of the account and can be removed by the device owner. This is an explicit export. Snapestry does not automatically duplicate other people’s uploads or transfer ownership to the host.

- The phone app uses [Expo MediaLibrary](https://docs.expo.dev/versions/v58.0.0/sdk/media-library/) with add-only access where required. It renders one page at a time and can resume from the first unsaved page while the sheet is open. Reopening the sheet starts a fresh export. Single-image sharing and ZIP sharing remain available.
- **Replace photo** opens the affected slot when a saved layout references unavailable media. Other frames, captions and decorations stay in place. Save the edit to keep it. Automatically generated pages can change until the user saves the layout.
- **Leave event** is for signed-in non-hosts. Leaving keeps shared uploads and any separate snapshots. It removes access to the live event, including that member’s event book and draft. **Remove from shared album** is a separate action on a member’s own live upload. Ordinary removals can leave a photo in a snapshot. Safety removals and account deletion under 012 remove affected snapshot references.
- **Local checks** — 19 mobile tests, Expo typecheck and lint, Android and iOS exports, and the production browser suite passed. A headless test with mocked native modules covered denied permission, a failed page write, resume, image and ZIP sharing, released temporary files and replacement from the export sheet. No emulator or live deletion was used.
- **Physical check, 31 December** — The owner confirmed that saving to the device works. Offline access, permission denial, cancellation and resume still need separate physical checks.
- **Next test** — Use a disposable photo in a test album. Save the edited book and export it before removing the test upload. Refresh the album, reopen the saved book, replace the missing frame and save again. Check that the other frames, captions and drawings stayed in place. Open the original JPEG offline in Photos or Gallery. Check any saved snapshot separately.

## Task 2.2 · Account deletion deployed on 31 December 2026

**Production** — The owner applied [012](../supabase/migrations/20261230001200_account_deletion.sql) from SnapestryDev. Before deployment, no live photos lacked both owner types and no snapshot references lacked a live source. A read-only check after deployment confirmed 12 migrations through `20261230001200`, cleanup tracking by uploader and the no-argument deletion function with security definer and empty search path. The authenticated role has execute permission. The anon and service roles do not. This check did not invoke deletion. Never apply the superseded mobile migration.

**Isolated test project** — The Git-ignored `.local/deletion-test` folder retains the separate test reference. That project was absent from the latest CLI listing. Verify availability before reuse. Check its project reference against the test dashboard and exclude the root reference before every remote change. On 31 December the empty project received 001–010 from `c025411` and 011 from `aec30ed`. A hosted query confirmed `tuckbook_private`, both action/view pairs and moderation. Migration 012 and the synthetic [deletion test](../supabase/tests/account_deletion.sql) passed together inside a transaction ending in ROLLBACK. Verified afterwards that history still ends at 011, the deletion RPC is absent and user and admin counts are zero. This rollback test was separate from the later production deployment.

**Behaviour for review** — Migration 012 removes account-linked uploads, including claimed guest photos and uploads in events the person has left. It removes the matching storage references from other members’ snapshots. Their other photos, private layouts and drafts stay intact. Unclaimed guest photos remain independent. This changes the retention wording in the original specification. The draft web pages and Expo warning now describe 012. Review [Apple’s shared-content guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion) and [Google Play’s deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) alongside the final policy.

- The existing Expo call in `src/mobile/library.tsx` is `db.rpc('delete_own_account')`. The equivalent API is authenticated `POST /rest/v1/rpc/delete_own_account` with JSON `{}`, the public API key and the user’s Bearer token. No ID parameter. A committed deletion returns JSON `true`. A subject whose Auth row is already gone returns `false`. Missing identity or execution permission is denied with SQLSTATE `42501`. Treat any response other than `true` as unconfirmed.
- Account, profile, membership, upload leases, preferences, books, projects, owned snapshots, admin access and blocks are removed transactionally. Safety records lose account references and the departing reporter’s notes. Existing purchase records lose their account link. A suspended user can still delete their own account.
- The earliest joined registered, unsuspended contributor becomes host, with membership ID as the tie-breaker. Old invitation links, both codes and the viewer PIN are invalidated. Without an eligible successor, the event is archived and invitations paused. Remaining members retain read access. Review shared event metadata, especially precise places and events with no remaining members, before launch.
- The private cleanup queue retains ownership after ordinary photo removal so later account deletion can find snapshot-only files. The read-only check found no pre-existing snapshot references missing a live source and no live photos missing both owner types. Recheck before rollout. Older receipts record the person who deleted the photo and cannot establish ownership. Never infer ownership from those receipts.
- The existing cleanup process handles full images and thumbnails asynchronously. Check scheduled cleanup, storage deletion, signed URL expiry, backups and device caches separately. [Supabase documents that issued JWTs can survive until expiry](https://supabase.com/docs/guides/auth/managing-user-data#deleting-users). Verify denial of private reads and writes on a second signed-in device as well as failed refresh. Downloads outside Snapestry cannot be recalled.

**Local evidence** — All nine rollback scripts passed, including [account deletion](../supabase/tests/account_deletion.sql). The disposable PGlite harness uses simulated roles and Auth, historical migrations 001–010 from `c025411`, then current 011 and 012. It tests identity, denial, forced rollback, claims, succession, archive fallback, storage keys, snapshot access and project isolation. TypeScript, all 42 unit/Edge tests and the production browser suite passed. Reproduce from SnapestryDev with the historical commit available locally.

```powershell
npm.cmd install --prefix .local/account-sql --no-save --package-lock=false --ignore-scripts @electric-sql/pglite@0.6.4
node scripts/test-account-sql.mjs
```

**Device check, 31 December** — The owner confirmed that account deletion worked as expected after deploying 012. Individual checks of the host’s saved layout, replacement frames and offline JPEG were not recorded separately. Two-device session invalidation, succession, snapshot-only uploads, claims, unrelated projects and R2 cleanup still need evidence. Use disposable accounts for any further deletion tests. Never delete the admin account.

## Stage 4 · Cloudflare rehearsal and hosted checks, 30 December 2026

**Admin sign-in** — The owner confirmed the moderation dashboard worked at http://localhost:5173/admin after switching to the allowed origin. Sign-out, other roles, revocation and moderation actions still need separate evidence. The Worker is local but email, uploads and admin actions use the configured backend. Keep codes and queue contents private.

**Quick upload** — The owner confirmed that quick upload worked. The device, origin and invitation method were not recorded. For a phone QR test, use **Invite → Contribute** in a hosted event in Expo. A guest link requires the host invitation token and an HTTPS `EXPO_PUBLIC_WEB_URL`. Otherwise the QR may contain only the eight-digit event code for signed-in app members.

**Photo claiming** — The owner confirmed a successful claim in the app. Rejection of a second attempt remains unverified. Under **Settings → Move uploads to your account → Claim photos**, try the same code once more and confirm it is rejected without duplicating the photo. Keep the code out of Git and chat.

**Local results** — `npm.cmd run test:production` passed. Port 5173 was busy, so the local Wrangler 4.177.0 test used port 8787 with `node tests/worker.mjs 8787`. It verified exact page and asset contents, guest invitations with and without a trailing slash, viewer links, direct admin access to the sign-in page and 404s. For the default preview run `npm.cmd run test:worker` in a second terminal. The packaging check `npx.cmd wrangler@4.177.0 deploy --dry-run --config wrangler.production.jsonc` passed. The separate config serves `dist-production/` with explicit [Cloudflare rewrites](https://developers.cloudflare.com/workers/static-assets/redirects/). The default `wrangler.jsonc` now targets the same production directory. No deployment or DNS change was made.

**Read-only hosted results**

- The production project has `tuckbook_private` and moderation 011. The 31 December check confirmed that 012 now provides `public.delete_own_account()`. Do not deploy the older mobile migration.
- A signed-out moderation request without Origin returned 401 `invalid_session`. The literal Origin `null` was denied. Preflight for `http://localhost:5173` returned 204 with a matching origin. Both 4174 previews, `http://127.0.0.1:8787` and `https://snapestry.co.uk` returned 403. A 204 preflight alone does not prove admin access.
- Public DNS returned Cloudflare nameservers, no apex A or AAAA answers and NXDOMAIN for www. Hosted pages could not be reached. Email DNS was untouched.

**Before public traffic**

1. Complete the signed-in role and guest checks below using disposable data. Check R2 CORS separately. Verify a phone QR upload and rejection of a reused claim code.
2. Resolve deletion, privacy review and the private release gates. Verify the exact intended HTTPS origin in the comma-separated `APP_ORIGINS` and in the existing private bucket’s CORS rules. Preserve required origins, credentials and native requests without Origin. Retest preflight, signed-out denial and signed-in access.
3. Review the target Worker and any existing deployment automation before publishing. Use `npm.cmd run build:production` and explicitly select `wrangler.production.jsonc`. Never deploy the prototype to the public domain. Verify the reviewed build on a controlled origin before attaching the public domain. Repeat direct routes, 404s, guest and staff checks after connection. Preserve mail records.

## Stage 3 · Public pages ready for local review

Run `npm.cmd run build:production` then `npm.cmd run preview:production`. Start at http://127.0.0.1:4174/. Edit the four pages in `production/` and their shared navigation in `production/layout.html`. The build generates static HTML. No Supabase settings are needed for these pages.

- `/` introduces the mobile app. **Open Snapestry** uses the installed app’s URL scheme. Add confirmed store links when available.
- `/support` covers guest uploads, claiming photos, safety and email support. The guest footer links to help and privacy.
- `/privacy` is a testing notice. Before publishing, confirm controller details, lawful bases, providers, transfers, retention and rights against [ICO guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/what-privacy-information-should-we-provide/). Keep private review notes outside Git.
- `/delete-account` gives in-app steps and an email route without sign-in. The button opens a draft. Users must send it and support must verify ownership and process the request. Verify delivery, completion and the [UK response timeframe](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/) before launch.

**Local evidence** — `npm.cmd run build:production`, `npm.cmd run verify` (42 tests and the browser suites) and `npm.cmd run build:cloud` passed. Chromium loaded all four pages with JavaScript disabled at five widths from 320 to 1366px. The local HTTP preview served clean URLs, trailing slashes and query strings. Navigation from the guest uploader to privacy and deletion worked. Guest and admin tests use mock services.

**Release blockers** — The privacy and deletion pages describe the pending Task 2.2 release. Keep them unpublished until the policy, mobile warning and hosted behaviour agree. Verify native links with and without the app installed, accessibility, real inbox delivery and hosted routes before switching traffic. Both Wrangler configs now target the slim site.

## Stage 2B · Web builds, guest uploads and moderation

- **Step 2A** — The preview and `production/public/_redirects` route `/e/<token>` to `guest.html` without changing the invitation URL. Direct viewer links with `?viewer=1` show app guidance and never open an upload session.
- The production build reads only public Supabase connection settings from cloud mode. Use `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (legacy anon supported). Missing settings display an unavailable state. Keep service and R2 credentials server-side. Use a disposable development project for connected checks. The exact preview origin needs permission in both `APP_ORIGINS` and R2 CORS.
- The guest page shares the prototype's invitation proof, IndexedDB queue, cropper, JPEG processing, signed PUTs and one-time code storage on the same origin. A preview consumes no seat. Guests can delete their own uploads. Copy the claim code before closing the tab, then use **Account → Move uploads to your account** in the app. The app link passes no invitation or claim code. App store URLs remain pending.
- **Local checks** — `npm.cmd run test:production` builds the site and tests the guest flow in Chromium at 320px using mock services. It covers viewer isolation, invalid, paused, full and closed invites, selection limits, retry after reload, code copying and confirmed deletion. A separate local HTTP check verified direct guest URLs and 404s for source, sample photos and standalone files.
- **Still unverified** — Hosted rewrites, production origins, R2 configuration, mobile Safari and Android behaviour, native links, the phone QR flow and rejection of a second claim.
- **Step 2B** — After building and starting the preview, open http://127.0.0.1:4174/admin directly. Use an existing moderator email and enter its six-digit code. Staff sign-in requests no account creation and never loads a profile, gallery or private project. Staff credentials use a separate session in the browser tab. Sign out from the dashboard when finished.
- **Authorization** — The production page uses the same moderation Edge Function as the prototype. Each list, preview and action still requires the caller’s verified identity in `admin_users`. An authorization failure clears the queue and photo preview. Opening an individual reported photo requests a signed URL valid for 60 seconds.
- **Local admin checks** — The production browser test uses mock email, Auth and Edge responses. It covers signed-out access, invalid codes, member and host denial, admin actions and cancellation, preview expiry, session refresh, access revocation and sign-out. A local HTTP preview served both `/admin` and `/admin/` without the prototype. No email was sent.
- **Live checks pending** — Verify real email delivery, the four roles, revocation, signed preview expiry, the production origin and direct routes with disposable data before release. Keep the existing hosted release checklist below for backend verification. Its port 5173 and `dist-cloud/` instructions refer to the prototype.
- **Other builds** — `npm.cmd run build:prototype` runs `build:cloud` and writes `dist-cloud/`. Use `npm.cmd run dev:cloud` on port 5173 for prototype sign-in, guest links and `/admin`. The demo still builds to `dist/` and the standalone command produces both offline files. Wrangler serves only the production directory. No deployment or traffic change was made.

## Task 2.1 safety removal policy

An authorized safety removal overrides frozen copies. Remove only the reported object's live row and matching full/thumbnail references across snapshots, including expired snapshots and copies retained after ordinary deletion. Keep the snapshot, other photos, layouts and private projects. Clients must clear unavailable placements and fall back to an eligible cover or an empty frame on refresh. Never send a book, caption or draft to a moderator. Ordinary deletion still preserves frozen copies. Member reports and blocks hide photos in shared galleries and new snapshots. They leave earlier private snapshots frozen.

Commit the removal and cleanup work together. The existing private cleanup job rechecks references before deleting both R2 objects and retries failures. Previously signed reads can work for up to 60 seconds. Already downloaded copies cannot be recalled. Safety removals are final and must bypass future Recently Deleted, restore and backup replay. Preserve the removal record and check it before any recovery. A report alone does not extend object retention.

## Lean Task 2.1 · Mobile integration on 31 December 2026

Implemented locally. Preset publishing, feedback, print interest and usage/cost views remain deferred. This uses existing Supabase and private R2 services, with no additional moderation provider. The baseline safeguard is a pre-upload notice, constrained reporting, personal hiding and human review. There is no automatic image classification.

### Expo moderation

In a signed-in live album, long press a photo or open it and tap **…**. **Report photo** submits one of five reasons and an optional note of up to 500 characters. **Block user** applies to registered uploaders across shared events. **Manage → Attendees** also offers blocking after the last visible photo has been reported. Unblock through **Settings → Blocked users** or the attendee list. Reports stay hidden after unblocking. These actions leave existing snapshots and private layout references intact. A moderator’s safety removal follows the separate policy above.

The mobile app uses the existing Supabase session and schema. No deployment, credential or dependency change is needed for the new controls. The signed-in client refreshes the filtered view after each change. If the refresh fails after a write, use **Settings → Support → Refresh albums**. The upload notice is shown in the event, profile and tutorial. The report form includes support@snapestry.co.uk.

**Owner check, 31 December** — Reporting, blocking and account suspension worked as expected. The individual permission and recovery checks below still need evidence.

**Next device check** — Keep the disposable contributor signed in while suspended. Confirm an upload fails in an open event with capacity. Unsuspend the contributor in the admin queue and retry the same upload. Unblock the contributor and dismiss the report. Confirm their other eligible photos return while the reported photo stays hidden for the reporter. Check the saved layout and frozen copy separately.

### Local evidence

- On 31 December all 23 mobile tests, Expo typecheck and lint, 42 backend tests and nine disposable SQL regressions passed. The mobile tests used a Supabase client with mocked HTTP. A separate mocked screen check exercised cancellation, a failed submission with retained note, retry, confirmation, unblock, guest actions and snapshot and preview visibility. No real report or block was submitted.

- `npm.cmd run verify` passed 42 Node tests and the browser suites, including the offline demo and simulated cloud reporting, blocking and moderation. Direct [Edge handler tests](../tests/photo-access.test.mjs) exercise all six operations with mocked Auth, admin lookup, database and signing. They cover unauthenticated, ordinary member, host and admin callers, loss of admin access, origin handling and suspended writes.
- `npm.cmd run build:cloud` passed with the existing Vite chunk-size warning. A separate strict TypeScript check passed for `supabase/functions/photo-access/handler.ts`. The Deno entry point and live signing were not exercised.
- Migration 011 and all eight [rollback scripts](../supabase/tests/) passed in disposable PGlite with pgcrypto and simulated Supabase roles and Auth. This run used the original 001–010 SQL from `c025411` unchanged, including the hosted public RPC names. Earlier tests that renamed the RPCs before applying 011 missed the deployment error. [Moderation SQL](../supabase/tests/moderation.sql) checks privileges, empty search path, RLS, both action names under suspension and both views under different identities. The separate 19-test Edge handler run passed. Hosted Auth, PostgREST, Cloudflare and R2 still need evidence.
- Migration 011 also accepts both legacy project arrays and the cloud writer's objects with a pages array. The closed-event test uses a fresh photo ID to avoid an unrelated guest lease conflict.
- A separate temporary smoke test applied 011 over existing open and resolved reports and called the Edge handler with a local SQL adapter and simulated Auth and R2. The backfill, role checks, preview, suspension, reinstatement, removal and admin revocation passed.

### Hosted schema and retry after SQLSTATE 3F000 and 42883

**Last recorded production state.** A subsequent catalog check on 29 December confirmed 011 in hosted history, both action/view names and `public.moderate`. Skip the migration retry on that database. The steps below document recovery for an older baseline. Live permission checks are still outstanding.

**Before 011.** The linked project is production. Its catalog showed versions 001–010, `tuckbook_private`, the six-argument `public.tuckbook_action` and `public.tuckbook_view()`. The report columns and constraints were still in their pre-011 state. The suspension column and moderation function were absent. The CLI dry run listed only 011. It did not execute SQL from the migration.

**Compatibility.** Migration 011 keeps both hosted public names. The current Edge Function calls the new service-only `public.snapestry_action` alias, which forwards to the same suspension check as `public.tuckbook_action`. The web app calls `public.snapestry_view()`, an invoker alias of `public.tuckbook_view()` that preserves the signed-in identity. Both action endpoints deny anonymous and authenticated API roles. Keep `tuckbook_private` outside the Data API. As in 002, `authenticated` has schema `USAGE` and explicit `EXECUTE` on the stable security-definer helper `tuckbook_private.can_write()` with an empty search path. Migration 003 already grants schema usage to `service_role`.

**Historical migration names.** The rebrand changed 001’s filename and the names inside local 002–010. A raw reset against those files still fails at 011. For an empty database use `npm.cmd run db:fresh` and the [isolated setup](../supabase/README.md). The scheduler example and setup guides now use the original internal names. Leave the live cleanup job in place.

Before 011, the following read-only SQL should return the first six functions, null for both new aliases and moderation, and `false` for the new column. After 011 all nine functions should exist and the column check should be true.

```sql
select to_regprocedure('tuckbook_private.my_event_ids()') as membership,
       to_regprocedure('tuckbook_private.media_used(text)') as media_check,
       to_regprocedure('public.tuckbook_action(uuid,jsonb,text,inet,boolean,text)') as original_actions,
       to_regprocedure('public.tuckbook_view()') as original_view,
       to_regprocedure('public.join_event_by_code(uuid,inet,text)') as join_code,
       to_regprocedure('public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric)') as photo_slot,
       to_regprocedure('public.snapestry_action(uuid,jsonb,text,inet,boolean,text)') as actions,
       to_regprocedure('public.snapestry_view()') as account_view,
       to_regprocedure('public.moderate(uuid,text,uuid,boolean,integer)') as moderation,
       exists(select from information_schema.columns where table_schema='public'
              and table_name='users' and column_name='suspended_at') as has_suspension;
```

If these checks match, retry the push in step 2. If the Task 2.1 Edge Function is already deployed, skip redeployment and verify its member operations after the migration. Investigate any discrepancy before pushing. Do not mark a failed migration as applied.

### Hosted release order

1. Check the linked **development** project, private R2, the scheduled [cleanup job](../supabase/KEEPSAKES.md), browser origins and matching beta flags as described below. Back up the database. Inspect the two read-only commands in Phase 1 step 2. With 001–010 applied expect only [20261229001100](../supabase/migrations/20261229001100_moderation.sql). Reconcile discrepancies before pushing. Check older steps if any migrations through 010 are missing.
2. **For the verified 010 baseline, apply 011 first** with `npx.cmd supabase@3.8.0 db push --remote`. This installs the two aliases required by the rebranded clients. Check the migration list through 011 and the catalog above. Run the rollback scripts separately in the development SQL Editor. Legacy report text becomes an “other” note limited to 500 characters. Old “resolved” entries become dismissed with no invented attribution.
3. Deploy `npx.cmd supabase@3.8.0 functions deploy photo-access --use-api` if the Task 2.1 function is pending. Keep the checked-in gateway configuration for guests. Verify PostgREST schema reload, a signed-in member action, a guest status request and account refresh. Older projects still awaiting 008 need the separate Phase 1 byte-size rollout first.
4. In the target Supabase SQL Editor, replace the placeholder with **your Auth user UUID** from Authentication → Users. Use this single statement after signing up. No migration seeds administrators.

```sql
insert into public.admin_users (user_id) values ('<YOUR_AUTH_USER_UUID>'::uuid) on conflict (user_id) do nothing;
```

5. Test the direct API first. Use the connected prototype only on localhost. For Cloudflare follow the production build checklist above. Keep privileged keys in Supabase only.

### Live evidence still needed

- [ ] Directly POST each moderation operation with no JWT, a member JWT, a host JWT and an admin JWT. Verify 401, 403, 403 and success respectively with valid disposable targets. Check revoked admin access immediately, blank unauthorized queue, rejected foreign browser origin and native calls without Origin.
- [ ] Report a photo, repeat the request, confirm one private record and personal hiding across reload, signed reads and new snapshots. Test another member's visibility and dismissal audit. Block and unblock an uploader across two shared galleries. Check that nobody else sees the block row.
- [ ] Check explicit preview only, expiry with a fresh uncached GET after 60 seconds and no public bucket access. Check that the response contains no private drafts, captions, layouts or other photos.
- [ ] Remove a reported cover with a frozen copy and a mixed private project, including after ordinary live deletion. Reopen and export as the owner, verify missing frames, intact unrelated work and denied stale reads. Confirm both R2 files disappear after cleanup, other files survive and capacity returns once.
- [ ] Suspend a disposable uploader with an outstanding reservation. Verify reserve, completion, code and link joins, claim, host edits and direct writes fail with the existing session. Unsuspend and retest. Verify the upload notice on web, guest and native screens. Record date, site revision, migration, function version and devices without tokens, URLs or private media.

### Expo and web contract

Use the Supabase project URL, public `apikey`, `Authorization: Bearer <access_token>` and JSON content type. No guest token on signed-in requests. Native clients can omit `Origin`. For Edge requests, a supplied browser origin must exactly match `APP_ORIGINS`. The literal origin `null` is denied. Never log signed URLs or persist them in projects.

Display this notice before picking or uploading, including guest and onboarding flows. No extra upload field is required.

> Only share photos you have permission to post. No illegal, explicit, unsafe or harassing content.

Use **support@snapestry.co.uk** for urgent concerns or escalation. Guest sessions are independent of registered accounts. Anonymous uploads can be reported and removed. Blocking or suspending an account requires a registered uploader. A suspension restricts writes by that account, including existing JWTs. It cannot identify a new anonymous QR session.

| Member operation | Request and successful response |
| --- | --- |
| Report a visible live photo | `POST /rest/v1/reports` with `{"photo_id":"<uuid>","reason":"privacy","note":"optional"}`. Use `illegal`, `harassment`, `unsafe` (explicit or unsafe), `privacy` (privacy or not my photo) or `other`. Note may be absent or null, at most 500 characters. Server derives reporter, event and uploader. One report per reporter/photo, including after dismissal. Repeats do not replace evidence. |
| Block | `POST /rest/v1/blocked_users` with `{"blocked_id":"<account uuid>"}`. Use the registered photo owner or another registered shared member. Both POSTs use `Prefer: resolution=ignore-duplicates,return=minimal` and return 201 with an empty body. |
| Unblock | `DELETE /rest/v1/blocked_users?blocked_id=eq.<uuid>` with `Prefer: return=minimal` returns 204 with no body. Refresh to confirm. |
| Personal history | `GET /rest/v1/reports?select=id,photo_id,event_id,reason,note,status,created_at,reviewed_at` or `GET /rest/v1/blocked_users?select=blocker_id,blocked_id,created_at` returns 200 and an array of only your records. Use explicit report columns. IDs are UUIDs, timestamps ISO strings, note and review time nullable. Status is `open`, `dismissed` or `removed`. |
| Refresh | `POST /rest/v1/rpc/snapestry_view` with `{}` returns 200 and the existing `{now,user,events}` or null for no profile. Use `user.blocked`, `user.hidden` and each event’s filtered `photos:[{id,owner}]`. Shared total remains capacity usage. Discard inaccessible cached media, favourites and pins. Render missing project references as empty frames. A dismissed report stays personally hidden. |
| Read an eligible photo | `POST /functions/v1/photo-access` with `{"action":"get","eventId":"<event or snapshot uuid>","photoId":"<uuid>","variant":"thumb"}` (or `full`) returns 200 and `{url,expiresIn:60}`. GET the signed URL without Supabase headers. |

PostgREST errors use `{code,message,details,hint}`. Handle 401 for absent/invalid authentication, 403 `42501` for denied writes, 400 `23514` for category/length checks, 400 `22P02` for invalid UUIDs and 409 `23505` for a concurrent duplicate. Refresh before retrying. RLS can make a read or delete return zero rows. A user can read their own suspension timestamp with `GET /rest/v1/users?select=suspended_at` (nullable).

**Admin only** uses the same Edge endpoint with `{"action":"moderate","operation":"list","filter":"open","offset":0}`. Filter is required, `open` or `resolved`. Offset defaults to zero. Success is 200 `{items,more}`, newest first, up to 20 per request. Each item is `{id,eventId,photoId,reason,note,createdAt,status,reviewedAt,uploaderId,suspended}`, with nullable uploader ID and boolean suspended flag. Other operations send `{"action":"moderate","operation":"view","reportId":"<uuid>"}`. View returns `{url,expiresIn:60}` for an available open report. Replace `view` with `dismiss` or `remove` for an open report, or `suspend` / `unsuspend` for its registered uploader even after review. Mutations return 200 `{"ok":true}`. Removal resolves all open reports for that object. Clients never supply the target account or object key.

Edge errors use `{"error":"<code>"}`. Handle 400 `invalid` or `ambiguous_session`, 401 `invalid_session`, 403 `forbidden` or `suspended` (account writes), 404 `not_found`, 409 `resolved` or `invalid_target`, 405 `post_required`, 413 `too_large`, 415 `json_required` and 502 `database_unavailable` or `unavailable`. Origin denial is an empty 403. Never call the service-only RPCs directly from a client.

## Phase 1 evidence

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
- [ ] Check the existing hosted Vault entries `tuckbook_photo_access_url` and `tuckbook_media_cleanup` and the existing cleanup job. Keep the identifiers unchanged. This job processes removed references. Scheduled event expiry is separate Phase 3 work.

### 2. Verify the backend before the website

Use the Task 2.1 release order above and the [Phase 1 rollout guide](../supabase/PLAN-FOUNDATIONS.md) for older photo measurements. From the repository root, inspect the linked project first.

```powershell
npx.cmd supabase@3.8.0 migration list --remote
npx.cmd supabase@3.8.0 db push --remote --dry-run
```

- [ ] Confirm the project and reconcile missing migrations through 011. Back up live data before applying changes.
- [ ] Confirm the current `photo-access` function is deployed before applying 008. It supplies the sanitized JPEG byte length. Follow the guide if both are pending.
- [ ] In the development Supabase SQL Editor, run [plan foundations](../supabase/tests/plan_foundations.sql) and the other [SQL regression scripts](../supabase/tests/) separately. Record any hosted failures.
- [ ] Check for old photos with missing sizes. Follow the guide’s one-time R2 measurement procedure if needed. Totals remain incomplete until the missing sizes are recorded.
- [ ] Verify Cloudflare uses `npm.cmd run build:production`, serves `dist-production` and accepts direct visits to `/e/<token>` and `/admin`. Match the public settings to the deployed backend.

### 3. Test two phones over HTTPS

Use disposable photos and two different accounts. The [two-phone walkthrough](../supabase/TASK-1.4.md) covers the individual screens.

- [ ] A creates an event. B scans its contributor QR without signing in or entering a PIN. B uploads two photos, interrupts one and retries. A sees each photo once. B can delete their own upload and cannot browse the gallery as a guest.
- [ ] B signs in on the same browser and claims the remaining upload. Check the seat and remaining allowance. In a separate guest session, test a cross-device claim and reject reuse of its code.
- [ ] Test an eight-digit join, repeat join, a viewer link with PIN, a paused contributor link, regenerated credentials and a full roster.
- [ ] Choose different favourites, exclusions and pin photos. Save different books and posts, reload and export. Confirm neither person, including the host, can access the other’s private work. Verify draft recovery and map pin placement.
- [ ] Test a snapshot after a live deletion and after leaving. Open the downloaded ZIP. Check progress, cancellation and a large event on a phone.
- [ ] In a separate development build with both preview flags off, check the two active Free slots, watermark on mixed projects, free editing, single saves and restricted ZIP and snapshot actions.

**Record the result** with the date, site revision, database version, function deployment, device/browser pair and any issues. Keep the broader [Task 2.1](ROADMAP.md#task-21-admin-and-moderation) items open.

## Run locally

Use `npm.cmd run dev:cloud` with the public cloud settings for the connected client. Use `Snapestry.html` or `Snapestry-Demo.htm` for sample data and simulated plans. These files run offline. Their demo accounts, purchase controls and invitation links cannot verify hosted behaviour.
