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

Git and build state checked 2026-12-30 19:18 UTC. Hosted evidence below is from earlier checks.

| Repo and local path | Branch | HEAD | Working tree |
| --- | --- | --- | --- |
| SnapestryDev · `%USERPROFILE%\OneDrive\Desktop\SnapDir\Snapestrydev` | `cleanup/v1` | `d3e533f5e374` | Dirty, Stage 3 public pages |
| Snapestry · `%USERPROFILE%\OneDrive\Desktop\SnapDir\Snapestry` | `cleanup/v1` | `269debf82be9` | Clean |

### Supabase

The 29 December read-only check found both repos linked to the same production project. It confirmed `tuckbook_private`, both `tuckbook_*` and `snapestry_*` action/view RPCs, and `public.moderate`. RLS is enabled on photos, reports, blocked_users and admin_users. Live role isolation is unverified.

Each filename is relative to its repo’s `supabase/migrations/`. Hosted versions reflect that check. Current remote state and identical SQL contents are unverified.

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
| Snapestry | `20261228001100_delete_own_account.sql` | Tracked | Pending at last check, version and RPC absent |

- SnapestryDev has exactly `supabase/functions/_shared/` and `supabase/functions/photo-access/`. Only `photo-access` is deployable. Snapestry has no functions folder.
- **Replay mismatch** — Local 002–010, `supabase/schedule_media_cleanup.sql` and `supabase/TASK-1.3.md` / `TASK-1.4.md` still reference `snapestry_private`. Local 011 expects `tuckbook_private`. A clean replay needs separate reconciliation. Preserve applied migrations and the existing cleanup job.
- Both repos have a file numbered 011 with different timestamps. The mobile deletion migration predates the applied moderation version. The mobile account screen depends on `delete_own_account()`. Reconcile migration order before deployment.

### Mobile and checks

- Expo SDK 58 (installed 58.1.5), React Native 0.88.2, strict TypeScript, Expo Router under `src/app/`. Native map via `react-native-maps`. Editor and reader use `src/mobile/studio.tsx` and `canvas.tsx` with shared geometry in `src/paper/design.ts`.
- Only `src/paper/Entrance.tsx` (welcome/tutorial) and `src/paper/Workspace.tsx` (web or optional illustrated map) use `"use dom"`.
- `src/mobile/api.ts` reads `snapestry_view`, falls back to `tuckbook_view` on `PGRST202` and calls `photo-access`. Mobile stores custom layouts in private `mobilePages`. Cross-client preservation and physical-device flows are unverified.
- **Cleanup** — Removed the unused Expo components, hooks, styles, sample graphics and reset script. All eight routes still reach the same 82 files. No app dependencies, platform icons, paper assets or active screens changed.
- **Local checks** — Before and after cleanup, the 16 mobile tests, Expo typecheck and lint passed. Both runs of `npm.cmd run verify` passed all 42 web/Edge tests, browser, offline and mock-cloud checks. Both `npm.cmd run build:cloud` runs passed with an existing bundle size warning.
- **Android** — The bundle compiled before and after cleanup. Both smoke checks stopped at Expo Go installation before Snapestry opened. The owner subsequently confirmed the app works. Detailed physical-device flows remain unverified.
- The eight SQL rollback passes in [CURRENT-STATE.md](CURRENT-STATE.md) used the pre-rebrand baseline. No database or hosted changes were made in this cleanup.

### Roadmap and blockers

- [ROADMAP.md](ROADMAP.md) now prioritises Free-only mobile v1. Phase 1 still needs hosted two-person privacy, upload and export evidence. Task 4.1 is active in the sibling Expo repo. Task 2.2 recovery and account deletion are incomplete.
- **Stage 3** — `npm.cmd run build:production` writes `/`, `/privacy`, `/support`, `/delete-account`, guest uploads and independent staff sign-in to `dist-production/`. Run `npm.cmd run preview:production` and open http://127.0.0.1:4174/. All four public pages passed local checks without JavaScript. Guest and staff tests use simulated services. Wrangler still targets `dist-cloud/`. No deployment was made.
- **Task 2.1** — The web controls and protected moderation queue exist. The last signed-out checks returned 401 `invalid_session` without Origin and from localhost. The public domain Origin returned 403. Recheck `APP_ORIGINS` before launch. Signed-in RLS and admin roles remain unverified.
- **Next cleanup step** — Before switching traffic, check the hosted environment with disposable accounts. Start by verifying whether `public.delete_own_account()` exists for Task 2.2. Resolve shared-photo retention and review the privacy notice before publication. Real email, admin access, QR upload, R2, mobile handoff and claims still need evidence. Mobile Task 2.1 remains the next feature.
