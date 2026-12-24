# Tuckbook — roadmap

**Proposed sequence · 23 December 2026**

Start with the online foundation for a mobile-first web app. Keep the [working local demo](CURRENT-STATE.md) available for design experiments. Reuse its screens, editor and layout model in the production app. Test the highest-risk phone features early, then build the full mobile experience on the same accounts, events and photos. The public marketing site comes later.

## The next milestone

**Two people on separate phones can make different private scrapbooks from the same event.**

1. The host signs in, creates an event and sends an invitation.
2. A friend opens a link or scans a QR code in their phone browser, enters the PIN and contributes photos without installing an app.
3. The host sees those photos. The friend can create an account and claim their uploads without consuming another seat.
4. Both members choose different favourites, exclude different photos and create personal scrapbooks.
5. Each closes and reopens the app, recovers their own work and exports it. Neither can retrieve the other’s private choices, even if one is the host.

Use this as the first end-to-end test. Keep the focus on collecting photos and making something worth keeping.

## Phase 1 — Online foundation

**Goal** — Get the shared event and private project journey working across devices.

- [ ] Establish a separate online development environment. Keep the sample database, account switcher, fixed verification code, demo clock, developer unlock and simulated purchases isolated from production.
- [ ] Implement real accounts, email verification, session recovery and account deletion. Add the planned Apple and Google sign-in paths.
- [ ] Create the shared database and private image storage. Store photos and thumbnails once. Reference them from private favourites, exclusions, post drafts, projects and presets. Extend the original single-event schema to cover multi-event pages and layers.
- [ ] Enforce host, contributor, viewer and guest permissions on the service. Test access with separate accounts, including revocation, blocked members and deleted photos.
- [ ] Implement stable invitation URLs, QR codes, PIN checks, link rotation, guest uploads and verified ownership claims. Keep the guest uploader usable without installation.
- [ ] Enforce creation limits, photo allocation and seat counts across simultaneous requests. Reserve slots during uploads, handle retries safely and add duplicate-photo detection.
- [ ] Add automatic draft saving, a visible save state, recovery after interruption and a plan for conflicting edits across devices. Retain the explicit option to save a named project.
- [ ] Design Recently Deleted while defining storage and retention. Decide who can restore photos, for how long, and how deletion affects capacity, existing layouts and access. Implement backups and test restoration.
- [ ] Run an early iOS and Android experiment with the existing mobile shell. Check large photo batches, HEIC conversion, two-finger editing, memory use, camera roll saving and sharing.

**Ready for beta when** the two-phone milestone works on a hosted test build, a failed upload can resume without duplication, and privacy checks pass using real sessions.

The [V1 specification](scrapbooking-app-v1-specification.md) proposes Supabase Auth and Postgres, private Cloudflare R2 storage and RevenueCat for purchases. These are proposed integrations. The demo has no provisioned cloud services.

## Phase 2 — Private web beta

**Goal** — Learn whether groups can use Tuckbook independently at real events.

- [ ] Host the mobile-first web app and guest uploader at stable HTTPS addresses. Give invited testers access to premium features without charging them or exposing developer controls.
- [ ] Add a short first-use flow explaining shared photos, private edits, passes, invitations and the option to start with past memories.
- [ ] Improve upload progress, cancellation, retry and handling of poor connections. Warn when a crop or low-resolution image may look blurry in an export.
- [ ] Add the Recently Deleted screen and recovery controls. Exercise the complete restore and permanent deletion process with test data.
- [ ] Provide a working support contact, privacy information and a way to handle reports before asking testers to contribute personal photos.
- [ ] Recruit roughly 20–30 people across several groups as an initial target. Include hosts, guests and people who only want to view photos. Test a trip, party or family gathering.
- [ ] Observe how many invitees upload, how many people complete and reopen a scrapbook, which exports they keep, and where they ask for help. Review failed uploads, abandoned edits and requests for clearer controls.

**Ready for the next phase when** hosts can run an event without coaching, guests can contribute from a link, and members can return to their work without lost edits or privacy issues.

## Phase 3 — iOS and Android

**Goal** — Make the shared product reliable on real phones.

- [ ] Connect the mobile project to the same production-ready accounts, event data, private storage and project sync as the web app.
- [ ] Validate camera roll access, image import and conversion, device maps, deep links, saved exports and the native share sheet on physical iPhones and Android phones.
- [ ] Refine touch gestures, keyboard handling, the full-screen reader and the editor on small screens. Test long books and large photo collections.
- [ ] Connect transactional push notifications and email. Schedule event expiry warnings and cleanup. Test foreground queue recovery after interruption.
- [ ] Implement real event pass purchases, localised pricing, transaction verification and restoration. Test failures, retries and stacked passes in the store sandboxes.

**Ready for release preparation when** the two-phone journey works across web, iOS and Android, including purchases, restores and permission-denied cases.

## Phase 4 — Public launch

**Goal** — Give people a dependable way to discover Tuckbook, create a book and keep a copy.

- [ ] Add whole-scrapbook PDF export alongside JPEG pages and stories. Check page order, crops, font rendering, image quality and large files.
- [ ] Curate polished presets using the existing editor. Continue making and testing layouts during earlier phases.
- [ ] Publish the marketing website, support pages, store links, screenshots and App Store and Google Play listings.
- [ ] Finalise terms, privacy disclosures, retention and deletion controls, moderation and customer support. Prepare review accounts and test data.
- [ ] Add privacy-conscious product analytics, error reporting and service monitoring. Test backup recovery, review storage costs and prepare a staged rollout.

**Launch when** people can sign up, invite, contribute, save, pay, restore and export on supported devices, and the team can respond to data loss, reports and support requests.

## Decisions and later ideas

- **Free editing experiment.** The current manual editor requires paid events outside developer mode. Test whether letting free users create and save private drafts before asking for an upgrade improves completion and willingness to pay. No change to the current pricing model is assumed.
- **Access and retention.** Confirm the restore window, what happens when the last eligible host leaves and how a saved book should represent photos that become unavailable. Preserve unrelated edits.
- **Later candidates.** Physical ordering and fulfilment, AI-assisted layouts, animated books, video, annual recaps, collaborative editing and uploads while the app is fully closed. Collaborative editing would require an explicit change to the private-by-default model.
