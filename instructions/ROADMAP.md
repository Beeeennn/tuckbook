# Snapestry roadmap

**30 December 2026 · App-first, Free-only v1**

The Expo app in the sibling `../Snapestry` repo owns events, albums, the map, private scrapbooks, editing and export on iOS and Android. SnapestryDev owns Supabase, photo storage access, guest uploads and internal moderation. Keep its prototype and offline demo available for regression tests.

Use [shared context](PROJECT-CONTEXT.md) for locked decisions and the latest technical state, [the checklist](CURRENT-STATE.md) for contracts and verification, and [the specification](scrapbooking-app-v1-specification.md) for detailed behaviour. Pricing and paid launch work in older documents are deferred. Stay at £0/month fixed cost on free tiers.

**Next task** — Finish Task 2.1 in the Expo app. Add Report and Block user to the photo actions, show the upload guidelines and test the results with two accounts. Run the hosted privacy checks alongside this work.

Task numbers are stable references. Tasks 2.1, 2.2 and 4.1 all contribute to v1.

## Phase 1 — Shared backend and privacy

- [x] **1.1** Supabase event roles, private preferences and projects, RLS and rollback tests.
- [x] **1.2** Existing entitlement checks and storage limits. Keep v1 free and omit pricing and upgrades from launch screens.
- [x] **1.3** Private R2 objects, signed access, capacity reservations, JPEG limits, metadata stripping and snapshot references.
- [x] **1.4** Prototype email sign-in, invites, guest uploads, event and claim codes, private projects, snapshots and exports.
- [ ] Verify two real accounts on separate devices. Check private edits and exports, guest claiming, interrupted uploads, deduplication and measured storage. Record evidence before closing Phase 1.
- [ ] Reconcile the historical schema mismatch in a disposable database before relying on clean replay. Preserve hosted `tuckbook_private`, the R2 bucket, Vault names and applied migration history.

## Phase 2 — Safe group beta

### Task 2.1 Admin and moderation

- [x] Implement the web report and block controls, private reports, server-side suspension and the protected `/admin` queue. Keep the admin tool available to staff during public web changes.
- [ ] Wire the [existing contract](CURRENT-STATE.md#expo-and-web-contract) into `../Snapestry/src/mobile/api.ts` and `src/mobile/photoActions.tsx`. Show acceptable-use guidance before upload and provide escalation to support@snapestry.co.uk.
- [ ] Test signed-out, member, host and admin calls directly. Confirm only verified admins can review, dismiss, remove or suspend. Check signed URL expiry, suspension on joins and writes, and access after unsuspension.
- [ ] Verify personal filtering on both clients. Safety removal must clear affected frozen references, bypass recovery and leave unrelated private projects intact.

### Task 2.2 Recovery and account deletion

- [ ] Reconcile the mobile account-deletion migration with the hosted migration history. Test the RPC, revoked sessions, host departure, ownerless photos, backups and group succession.
- [ ] Define recovery permissions, windows and capacity. Test Recently Deleted, restoration, expired snapshots, deleted covers and mixed-event projects before enabling permanent cleanup.
- [ ] Test draft conflicts, long books, retry and cancellation, duplicate selections and low-resolution crop warnings on phones.

## Phase 4 — Native release and supporting web pages

### Task 4.1 Expo app and device checks

- [x] The active SDK 58 app uses Expo Router in `../Snapestry/src/app/`, native map and editor code in `src/mobile/` and shared artwork in `src/paper/`. The shell inside SnapestryDev is historical.
- [ ] Validate email sign-in, invite links, onboarding, denied permissions, HEIC conversion, foreground upload retry and map gestures on physical iOS and Android phones.
- [ ] Reopen saved private layouts across sessions. Check JPEG output, sharing, memory use and offline sample mode. Keep working DOM onboarding and illustrated map paths until replacements are tested.

### Task 4.2 Public web and store readiness

- [x] Stage 2B, Step 1. Separate the production build (`dist-production/`) from the connected prototype (`dist-cloud/`) and offline demo.
- [x] Stage 2B, Step 2A. Build the standalone `noindex` guest uploader at `/e/<token>` with no sign-in or install. Exercise retry, limits, deletion and claim codes locally.
- [x] Stage 2B, Step 2B. Add independent staff email sign-in and protected moderation at `/admin`. Test the four roles and revocation locally.
- [x] Stage 3. Build and test `/`, `/privacy`, `/support` and `/delete-account` locally. Keep help and deletion requests available without the app or a login.
- [ ] Finalise the privacy notice, resolve shared-photo retention under Task 2.2 and verify account deletion end to end. Publish the reviewed pages and check accessibility. Add App Store and Google Play links when available.
- [ ] Check installed-app links, guest expiry, poor connections and photo selection on mobile Safari and Android browsers.
- [ ] Verify live staff access, guest claims and direct links before switching traffic. Check `APP_ORIGINS` for browser requests and retain native calls without Origin.
- [x] Domain, Cloudflare DNS, support inbox and Supabase SMTP are configured.
- [ ] Check delivery, backups, storage alerts and support response. Track private launch gates outside Git. Prepare store privacy forms, screenshots, review data and closed testing.

**Release check** — A host can invite a guest, both can contribute, and members can save and reopen private work, export, report abuse, get support and delete their accounts. Record physical-device and hosted evidence separately from local results.

## Phase 3 — Parked for v1.1 review

- **3.1** Stripe, RevenueCat, paid plans, pricing screens, paywalls, entitlements for purchases and purchase restoration.
- **3.2** PDF exports, 90/30/7-day expiry jobs and renewal proposals.
- Also deferred are Apple and Google sign-in, push notifications, preset publishing, feedback and print-interest views and full usage/cost dashboards.

Physical ordering, assisted layouts, animated books, video, recaps, translations, background uploads and collaborative editing remain future ideas.

## Checks for each change

Keep strict TypeScript and preserve `src/local.ts`. Keep service keys and R2 credentials server-side. Keep credentials, personal data and local QA captures out of Git.

- **SnapestryDev** — Run `npm.cmd run verify` and `npm.cmd run build:cloud`. Add rollback tests for database changes. Check generated standalone files before committing.
- **Snapestry** — Run `node --experimental-strip-types --test scripts/mobile.test.mjs`, `npx.cmd @expo/agent-cli typecheck` and `npx.cmd @expo/agent-cli lint`. Check launch on a physical phone and record any device limitations.
