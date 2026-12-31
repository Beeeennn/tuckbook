# Snapestry shared project context

## 1. Product Intent & Locked Decisions (do not overwrite without asking)

- **Product** — Snapestry is a UK group photo-sharing and tactile scrapbook app. Use warm cream cardstock, sharp photo edges and Polaroid styling.
- **Launch** — App-first, Free-only v1. The native Expo app owns the scrapbook, editor and map. Keep the public web surface to a slim `noindex` guest uploader at `/e/<token>` plus `/privacy`, `/support` and `/delete-account` for store readiness.
- **Budget** — £0/month fixed costs right now. Stay on free tiers and avoid paid third-party APIs.
- **Domain and email done** — `snapestry.co.uk` uses Cloudflare DNS. Resend Forge sends from Ireland (`eu-west-1`). Resend Inboxes receives `support@snapestry.co.uk` as “Snapestry Support”.
- Supabase Custom SMTP uses `noreply@snapestry.co.uk` via `smtp.resend.com` port 465. The `_dmarc` TXT record is `v=DMARC1; p=none;`. DNS-only CNAMEs stay unproxied.
- **Naming** — Keep `tuckbook_private`, the existing R2 bucket and Vault key names unchanged. Only user-facing prefixes such as `TB-` claim codes are candidates for `SN-` cleanup.
- **Parked for v1.1** — Stripe billing, RevenueCat, paywalls/pricing UI, Google/Apple sign-in, push notifications, PDF exports, 90/30/7-day expiry cron jobs, preset publisher and full usage/cost dashboards.

Private gates are tracked outside Git. Keep personal, contract and legal details out of the repo.

- [ ] Trade mark overlap check
- [ ] Outside-business/employment check
- [ ] UK ICO Tier 1 fee before holding external user data
- [ ] Apple Developer / Google Play fees & 12-tester closed test

## 2. Live Technical State (Codex owns & refreshes this section)

Git state on 2026-12-31 at 14:34 UTC. Local checks include 23 mobile tests, Expo typecheck and lint, Android and iOS bundles, 42 backend tests and nine disposable SQL regression scripts.

| Repo and local path | Branch | HEAD | Working tree |
| --- | --- | --- | --- |
| SnapestryDev · `%USERPROFILE%\OneDrive\Desktop\SnapDir\Snapestrydev` | `cleanup/v1` | `aec30ed1251e` | Dirty, documentation |
| Snapestry · `%USERPROFILE%\OneDrive\Desktop\SnapDir\Snapestry` | `cleanup/v1` | `90ec302ad021` | Dirty, mobile moderation, native sign-in and tests |

### Supabase

The 29 December read-only check found both repos linked to the same production project. It confirmed `tuckbook_private`, both `tuckbook_*` and `snapestry_*` action/view RPCs, and `public.moderate`. RLS is enabled on photos, reports, blocked_users and admin_users. Live role isolation is unverified.

Each filename is relative to its repo’s `supabase/migrations/`. Production history through 011 was checked on 29 December. On 31 December a read-only check confirmed 12 migrations through 012 and the deletion RPC. Identical SQL contents are unverified.

| Repo | Migration | Local Git | Hosted version |
| --- | --- | --- | --- |
| SnapestryDev | `20261224000100_snapestry_schema.sql` | Tracked | Applied |
| SnapestryDev | `20261224000200_snapestry_rls.sql` | Tracked | Applied |
| SnapestryDev | `20261224000300_photo_access.sql` | Tracked | Applied |
| SnapestryDev | `20261224000400_cloud_adapter.sql` | Tracked | Applied |
| SnapestryDev | `20261224000500_guest_claims.sql` | Tracked | Applied |
| SnapestryDev | `20261224000600_event_codes.sql` | Tracked | Applied |
| SnapestryDev | `20261224000700_snapshots.sql` | Tracked | Applied |
| SnapestryDev | `20261225000800_plan_foundations.sql` | Tracked | Applied |
| SnapestryDev | `20261225000900_onboarding.sql` | Tracked | Applied |
| SnapestryDev | `20261226001000_viewer_codes.sql` | Tracked | Applied |
| SnapestryDev | `20261229001100_moderation.sql` | Tracked | Applied |
| SnapestryDev | `20261230001200_account_deletion.sql` | Tracked | Applied in production on 31 December. Owner confirmed deletion works |
| Snapestry | `20261228001100_delete_own_account.sql` | Tracked | Absent, superseded by web 012. Do not apply |

- SnapestryDev has exactly `supabase/functions/_shared/` and `supabase/functions/photo-access/`. Only `photo-access` is deployable. Snapestry has no functions folder.
- **Replay mismatch** — Local 002–010, `supabase/schedule_media_cleanup.sql` and `supabase/TASK-1.3.md` / `TASK-1.4.md` still reference `snapestry_private`. Local 011 expects `tuckbook_private`. A clean replay needs separate reconciliation. Preserve applied migrations and the existing cleanup job.
- The Expo call `db.rpc('delete_own_account')` and the confirmation in `../Snapestry/src/app/account.tsx` match deployed 012. It removes linked uploads from albums and snapshots, transfers hosting to the earliest eligible contributor and archives events without a successor. Device exports remain independent.

### Mobile and checks

- Expo SDK 58 (installed 58.1.5), React Native 0.88.2, strict TypeScript, Expo Router under `src/app/`. Native map via `react-native-maps`. Editor and reader use `src/mobile/studio.tsx` and `canvas.tsx` with shared geometry in `src/paper/design.ts`.
- Only `src/paper/Entrance.tsx` (illustrated tutorial) and `src/paper/Workspace.tsx` (web or optional illustrated map) use `"use dom"`. After a DomWebView error on Send code, email, verification, event codes and registration moved to `src/mobile/sign-in.tsx`. Mocked flows passed. Confirm Send code on a phone before testing moderation.
- `src/mobile/api.ts` reads `snapestry_view`, falls back to `tuckbook_view` on `PGRST202` and calls `photo-access`. Mobile stores custom layouts in private `mobilePages`. Cross-client preservation and physical-device flows are unverified.
- **Cleanup** — Removed the unused Expo components, hooks, styles, sample graphics and reset script. All eight routes still reach the same 82 files. No app dependencies, platform icons, paper assets or active screens changed.
- **Local checks** — Before and after cleanup, the 16 mobile tests, Expo typecheck and lint passed. Both runs of `npm.cmd run verify` passed all 42 web/Edge tests, browser, offline and mock-cloud checks. Both `npm.cmd run build:cloud` runs passed with an existing bundle size warning.
- **Android** — The bundle compiled before and after cleanup. Both smoke checks stopped at Expo Go installation before Snapestry opened. The owner subsequently confirmed the app works. Detailed physical-device flows remain unverified.
- All nine SQL rollback scripts passed in disposable PGlite. On 31 December the isolated hosted test project reached 011. The 012 regression passed inside a rolled-back transaction. SnapestryDev targets production. The mobile CLI link was absent on recheck. The separate test reference remains in `.local/deletion-test`, but that project no longer appeared in the CLI listing.

### Roadmap and blockers

- [ROADMAP.md](ROADMAP.md) now prioritises Free-only mobile v1. Phase 1 still needs hosted two-person privacy, upload and export evidence. Task 4.1 is active in the sibling Expo repo. Task 2.2 recovery and account deletion are incomplete.
- **Stage 3** — `npm.cmd run build:production` writes `/`, `/privacy`, `/support`, `/delete-account`, guest uploads and independent staff sign-in to `dist-production/`. Run `npm.cmd run preview:production` and open http://127.0.0.1:4174/. All four public pages passed local checks without JavaScript. Guest and staff tests use simulated services. Wrangler still targets `dist-cloud/`. No deployment was made.
- **Stage 4, 30 December** — Local routes and a packaging dry run passed with `wrangler.production.jsonc`. Default Wrangler still targets the prototype. Cloudflare DNS has no apex A/AAAA answers and www returned NXDOMAIN. The linked Edge Function returned 401 without Origin, 204 on preflight from `http://localhost:5173` and 403 from the public domain and 4174 previews. No deployment or hosted changes.
- **Permanent copies** — The owner confirmed device saving on 31 December. My scrapbook → Save a permanent copy writes JPEG pages to the phone’s library. All 19 mobile tests, Expo typecheck, lint, both native bundles and production website checks passed.
- **Next step** — Check suspended uploads, unsuspension, unblocking and dismissal with the [device test](CURRENT-STATE.md#expo-moderation). Then scope Recently Deleted. The owner confirmed reporting, blocking, suspension, admin access, quick upload, claiming and account deletion. Role isolation, signed URL expiry, safety removal, repeat claim denial, phone QR scans, production origins and privacy review remain open.
