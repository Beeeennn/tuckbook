# Snapestry v1 release audit

31 December 2026 · App-first, free-only v1 · Local review

**Follow-up on 31 December** — Local changes cover the five highest priorities. Migration 013 protects the book and separates preferences. Expo checks save size, offers local recovery and sanitises approximate places. The fresh-database generator verifies the original names, and both Wrangler configurations select the slim site. See [release order and checks](../instructions/CURRENT-STATE.md). The findings below describe the original audit baseline.

**Recommendation** — Continue private testing with disposable material. Hold the external beta until the hosted and device checks pass.

This review covers the Expo app, the Supabase and R2 integration, the public site and staff moderation. Mobile paths refer to the sibling `Snapestry` repo at `3ebe4dd`. Backend and web paths refer to `SnapestryDev` at `f3cccd0`, with the working roadmap and shared context. The scope excludes Recently Deleted and the parked paid features.

## 1. Protect saved work before adding features

### 1A. A stale favourite can erase a newer book · Reproduced

**Impact** — A person using two devices can silently lose saved pages and the title of a live-event scrapbook. A stale session can also overwrite changes to the same book made by another client. This concerns two sessions belonging to the same user.

**Evidence** — In disposable Postgres with the historical 001–010 SQL and current 011–012, a synthetic member saved a book with a title and a page. I verified both fields. A second successful book write representing an older client setting a favourite kept the favourite and removed both fields. The transaction rolled back.

- Mobile `src/mobile/library.tsx:137–144` sends the entire cached book for a favourite. `src/mobile/photoActions.tsx` also uses book saves for skip and exclusion changes.
- Backend [008, lines 544–564](../supabase/migrations/20261225000800_plan_foundations.sql#L544) preserves the post draft and pin separately but replaces the rest of the live book. The historical version used by the test has the same behaviour.

**Fix first** — Give preference changes narrowly scoped writes. Check a book revision on design saves and reject stale writes while keeping the pending local edit available. Handle older clients during rollout. Use a new migration and preserve applied history.

**Acceptance** — Open the same book twice. Save a new caption, page and title in A. Toggle favourite, exclusion and full-screen skip in stale B. Reopen both sessions and check every design change survives. Then edit the design on both devices and verify B gets a recoverable conflict. Include stale saves after a scrapbook deletion.

### 1B. Detailed pages can outgrow the save request · Reproduced size, local code review

The app keeps the working draft in memory and sends the entire design on Save. The Edge handler rejects bodies above 524,288 bytes. A synthetic book built with the app’s `stroke()` function reached **531,372 bytes with 22 strokes of 500 points**. This measured request size is an example. The exact threshold varies by design. No oversized request was sent to a live service.

The API has no specific recovery message for `too_large`. Retrying the same payload cannot succeed. A failed save can leave the only current copy in the editor.

- Mobile `src/mobile/ink.tsx:21–46`, `composition.ts:103–127`, `studio.tsx:129–135,257–278` and `api.ts:43–65`.
- Backend [request limit](../supabase/functions/photo-access/handler.ts#L278) and [413 response](../supabase/functions/photo-access/handler.ts#L56).

**Fix** — Measure the serialized request before sending, simplify stroke coordinates without changing the rendered path noticeably and recover unsaved edits after a restart. Scope any recovery data to the account and clear it on sign-out or deletion. Test a drawing-heavy book just below and above the limit, including a failed save and reopening.

### 1C. Session and access changes can leave stale content on screen · Code review

The app starts and stops token refresh with app state. This does not refresh album data. A photo already displayed can stay mounted after another device blocks the uploader, an admin removes it or membership changes. Expiring a signed URL does not remove pixels already loaded. This review did not establish any new server access after revocation.

See mobile `src/mobile/library.tsx:45–91`, `print.tsx:29–89`, `src/app/events.tsx:621–635`. Local report and block actions already filter the library. Extend that protection to changes from other sessions.

**Fix** — Refresh on foreground and when returning to a sensitive view. Clear unavailable photo sources and close obsolete options while preserving private layout geometry and unsaved edits. Exercise two devices, poor connectivity, session revocation and an open full-screen photo.

## 2. Privacy, moderation and event management

| Finding | Evidence and consequence | Recommended check or change |
| --- | --- | --- |
| Approximate pins can still identify a venue | **Reproduced with a mocked search.** When Photon has no town or city, `src/mobile/places.ts:146–163` can use the exact venue name or postcode as the city. `location.tsx:48–54` rounds only the coordinates. A synthetic venue survived in the shared city field even after rounding. The search result also retains a more detailed display label, which the create path can forward. | Use an allowlist for shared place fields. In approximate mode use a safe locality or generic label. Show exactly what invitees will see. Test a postcode, named venue, rural pin and a search with no locality. |
| Hosts cannot perform key event controls in the shipping app | `src/app/event.tsx:471–529` offers attendee blocking, refresh and snapshots. `src/mobile/viewing.ts:4–12` limits live photo removal to the uploader. The [role matrix](../instructions/scrapbooking-app-v1-specification.md#L17) also assigns hosts removal of another upload, membership management, invite management and closing or reopening events. A personal block does not revoke membership. | Prioritise pausing or rotating a leaked invitation and removing an attendee. Then cover host removal of an upload and closing or reopening the event. Keep existing server checks. Do not grant event hosts admin powers. |
| Free users may see an unavailable snapshot action | `src/app/event.tsx` offers Save snapshot on live cloud albums. [008, lines 657–659](../supabase/migrations/20261225000800_plan_foundations.sql#L657) can return `plan_required` on Free when the server’s pre-beta setting is off. [The regression test](../supabase/tests/plan_foundations.sql#L61) exercises this case. Current hosted flag unverified. | Settle the free-only behaviour explicitly. Hide an unavailable action or allow it consistently under a defined free entitlement. Avoid enabling a blanket pre-beta override just for snapshots. No paywall needed. |
| The upload notice and account acceptance cover different things | `src/mobile/sign-in.tsx:165–171` asks for permission to share photos. The broader content rules appear separately in `moderation.ts`, event uploads and [guest upload](../src/Upload.tsx#L135). No versioned acceptance of the broader rules was evident. The current human review flow starts after a report. | Before public testing, make the accepted rules explicit for contributors and guests, document the response process and assess a free preventive safeguard. Test content and user reporting, including a guest without an account. |

The last item is a store-review risk. [Google Play’s user-generated content policy](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) describes acceptance of terms, moderation, reporting and blocking. [Apple’s guidelines, sections 1.2 and 5.1.1](https://developer.apple.com/app-store/review/guidelines/) address filtering, reports, blocking, contact details and accessible privacy information. No store approval or legal conclusion is implied.

**Moderation evidence** — The owner confirmed reporting, blocking and suspension. The existing local tests cover role checks, signed previews and personal filtering. Still verify direct hosted access for signed-out, member, host and admin callers, expiry of a fresh uncached preview, suspension with a pending upload, unsuspension, unblocking, dismissal and safety removal against a mixed private layout. Preserve native requests without Origin and explicit browser origin checks.

**Account deletion evidence** — The owner confirmed deletion and device saving. The SQL tests cover successor selection and snapshot cleanup. Independently verify sign-out on a second device, the hostless case, claimed photos, unrelated projects and deletion of both storage variants. Keep completed device JPEGs outside the account lifecycle.

## 3. Release and deployment blockers

### Database rebuild and cleanup

**Reproduced** — A fresh disposable database applying the checked-in migrations in order stopped at [011’s dependency guard](../supabase/migrations/20261229001100_moderation.sql#L3) with SQLSTATE `P0001`. The repository’s renamed baseline creates different internal names. The [test harness](../scripts/test-account-sql.mjs#L10) instead reads 001–010 from commit `c025411`. That history plus current 011–012 passed all nine SQL tests.

[The scheduler example](../supabase/schedule_media_cleanup.sql#L6) also refers to renamed Vault keys and a different private schema. This is a rebuild and maintenance risk. It does not establish that the existing hosted cleanup job is broken.

**Fix** — Provide a reproducible fresh-install baseline matching `tuckbook_private`, the live RPCs and existing Vault names. Check new installs and upgrades independently in CI. Preserve hosted history. Verify the actual cleanup job with disposable objects before depending on storage erasure.

### Native builds, maps and branding

- **Confirmed by resolved Expo config.** No Android package or iOS bundle identifier was present. Agree stable identifiers before signing. Local exports prove JavaScript packaging only.
- **Android map risk.** No Android Google Maps configuration was present in the resolved Expo config. The native map is the default and the preview component independently renders a native map, including when the illustrated home map is selected. See `src/app/events.tsx:221,331–366`, `src/mobile/atlas.tsx:15–56,112–136` and `src/mobile/location.tsx:176`. [Expo’s map setup](https://docs.expo.dev/versions/latest/sdk/map-view/) distinguishes Expo Go from standalone distribution. For the current £0 plan, test the illustrated map and a working preview fallback throughout the Android app before considering any provider change.
- **Confirmed by asset inspection.** The general icon, Android foreground and favicon still show Expo artwork. The iOS icon definition names the Expo symbol. Replace the launcher, monochrome, iOS and favicon artwork with the existing Snapestry identity and check a real installation. See `app.json:7–24` and `assets/expo.icon/icon.json:9`.

### Website and links

- **Deployment hazard.** [Default Wrangler config](../wrangler.jsonc) and [production config](../wrangler.production.jsonc) name the same Worker. The default serves the full prototype. The production target serves only the intended public pages, guest entry and staff tool. Make accidental publication of the prototype impossible before attaching the domain. Use an explicit production command and a separate target or local-only configuration for the prototype.
- **Public access unverified.** Local checks for the four public pages passed. DNS resolution failed here for the apex homepage, privacy, support and deletion pages, including a network-enabled retry. This does not prove a worldwide outage. Verify DNS, HTTPS, the guest browser origin and R2 CORS from an independent connection. The earlier documented production-origin rejection remains open.
- **Link handoff.** The landing page uses `snapestry:///`. Mobile has a scheme but no configured iOS associated domains or Android intent filters. The invitation QR uses a guest HTTPS URL only when both a host token and HTTPS base are present. Otherwise it encodes eight digits. Test both paths. Keep guest upload available without installation. Add store fallbacks when listings exist.
- **Privacy discoverability.** Settings only renders the policy link if `EXPO_PUBLIC_PRIVACY_URL` is present (`src/app/account.tsx:97–98,426`). Actual release values were not inspected. Require a working link in the release build. The guest claim instructions say “Account” while the app uses “Settings”.

## 4. Mobile reliability and usability

These are source findings and device-test priorities. I did not run an emulator or claim a visual pass on a phone.

| Area | Current behaviour | Recommended action |
| --- | --- | --- |
| Sign-in and first launch | `src/mobile/api.ts:8–20` falls back to a local preview when either public setting is missing. The tutorial hands off to native sign-in in `welcome.tsx`. The previous WebView error needs a phone retest. | Keep explicit preview mode. Fail the release build if configured for preview unintentionally. Verify a cold launch, invalid code, change email, backgrounding to read email, event-code entry and returning to an unsaved tutorial draft. |
| Photo selection | `src/mobile/photos.ts:13–19` takes only the first selected asset. `src/app/event.tsx:179,207–215` stores a single pending pick in screen state. “Add photos” implies multiple selection. | Choose honest single-photo copy or implement a bounded batch. Check HEIC, duplicate picks, interrupted PUT and completion, app backgrounding and leaving the screen during retry. Keep one stable upload ID per retry. |
| Capacity and suspension messages | The album displays the number of visible photos. Filtering makes this different from actual capacity. `src/mobile/api.ts:43–65` lacks specific messages for suspension, plan restrictions and oversized edits. | Show personal spaces remaining and distinguish event capacity from filtered photo count. Explain when to retry, reduce a draft or contact support. Do not prompt repeated retries on a suspended account. |
| Editor navigation | `src/mobile/studio.tsx:279–291,1321–1348` guards its own exit button and Android back. `src/app/viewer.tsx` disables gestures for the viewer. No equivalent route-removal guard was evident in `src/app/editor.tsx` or the stack layout. | On iOS, edge-swipe out of a dirty book and post. Ensure the save prompt protects every way out, including during a slow save. Test reopening after process termination. |
| Export memory | `src/mobile/export.tsx:175–217` saves JPEGs one at a time but collects all ZIP bytes before calling synchronous `zipSync`. No split into 50-image parts was found. A page ZIP also differs from an archive of original snapshot photos. | Keep sequential device saves. Measure peak memory on a long book and test cancel, low storage and denied permission. Bound or split ZIPs before offering very long exports. Clarify which archive the free product promises. |
| Refresh and feedback | `src/app/events.tsx:622–635` uses a notification bell for manual refresh. The native map loading indicator disappears after eight seconds even if the map never reports readiness (`src/mobile/atlas.tsx:90–96`). | Use a labelled refresh control. When the map times out, show retry and list or illustrated-map alternatives. No push service is needed. |
| Visual consistency and accessibility | The shared native controls in `src/mobile/paper.tsx` have defined themes and button labels. The sign-in loading and error states also use separate values in `ui.tsx`. Some actions require long press or a full-screen overflow menu. | Reuse the existing paper palette and spacing. Verify large text, VoiceOver and TalkBack, selected report reasons, keyboard dismissal and photo options on a narrow phone. Test the editor’s non-gesture alternatives and low-contrast states in both themes. |

## 5. Dependencies and configuration

**Second priority follow-up, 31 December** — The table below records the original findings. Both revised lockfiles returned zero findings locally. The web repo now locks Vite 7.3.8, Wrangler 4.177.0, Miniflare’s patched WebSocket dependency and PGlite. SDK 58 stays in place with targeted overrides for SVG selection and fingerprint matching. See [the release checklist](../instructions/CURRENT-STATE.md) for the checks and remaining evidence.

| Scope | Audit result | Interpretation |
| --- | --- | --- |
| Mobile committed lockfile | 7 findings in both full and production-only npm audits. 2 high and 5 moderate. | Both high results are indirect, on `css-select` and `domutils` through `react-native-svg`. Expo and `react-native-svg` also appear as direct moderate findings. Check SDK-compatible upgrades and rerun drawing, map, icon and build tests. |
| Web package manifest | A fresh isolated resolution had 1 critical and 1 moderate finding including development packages. Production-only audit returned 0. | The critical result concerns Vite 5.4.21, a development dependency. The repo has no tracked web lockfile. Resolve and commit a reviewed lockfile and move the toolchain to a supported version. Retest the private prototype, offline demo, production site and Worker packaging. |

Severity counts are registry results for these dependency trees. They do not demonstrate exploitability or an incident. The web resolution may differ from an older installation. Avoid blind forced upgrades. See [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit/) and [Vite release support](https://vite.dev/releases).

Neither Git index had files matching the checked environment, signing-key or Supabase temporary-state patterns. No privileged key usage was visible in the reviewed mobile client. This was a filename and source review. Secret values, Git history for secrets, deployed secrets and production logs were outside scope.

## 6. What passed and what remains

| Check | Result on 31 December |
| --- | --- |
| Mobile `node --experimental-strip-types --test scripts/mobile.test.mjs` | 23 passed, including mocked report, block and retry behaviour |
| Expo agent CLI typecheck and lint | Both passed |
| Expo export for Android and iOS | Both JavaScript bundles produced. No signed application was installed |
| Web `npm.cmd run verify` | Passed in an isolated copy of the Git revision using fixture connection settings. Includes 42 Node tests and browser checks for the prototype, offline demo, mock cloud, public routes, guest and staff flows |
| Web `npm.cmd run build:cloud` | Passed with a chunk-size warning. This produces the private prototype |
| Disposable SQL regressions with historical baseline | All nine passed, including deletion and moderation |
| Additional targeted checks | Reproduced the stale-book overwrite, clean replay failure and precise place-name fallback. Measured the oversized save payload |
| Public site and live services | Apex DNS could not be resolved here. Production accounts, permissions, storage deletion, email delivery, push or deployment were not exercised |

### Recommended order

1. **Protect the book.** Commit a failing stale-write regression, separate preference writes, add revision checks and protect oversized or interrupted edits. Verify the two-session scenario in section 1A.
2. **Make deployment repeatable.** Resolve the migration baseline and scheduler documentation, separate the production Worker from the prototype and address the toolchain advisories.
3. **Prepare a real device build.** Set identifiers and branding, confirm the Android map approach, check the public settings, correct approximate place handling and resolve the Free snapshot mismatch.
4. **Run a two-account rehearsal.** Use a host and contributor with disposable photos. Check independent edits and exports, moving between devices, host controls, invite rotation, reporting, blocking, suspension, deletion and an unrelated private scrapbook. Record platform, build, action and result without private media or identifiers.
5. **Before inviting external users**, verify public HTTPS routes, the guest QR flow and replay rejection, store disclosures, contact and response procedures, and the private launch gates already tracked outside Git.

No app code, migrations, dependencies, account state or deployed services were changed by this audit.
