# Snapestry roadmap

**25 December 2026 · One plan for product, engineering and founder work**

**Next action** — Complete the [hosted Phase 1 checks](CURRENT-STATE.md). The next feature task is [2.1](#task-21-admin-and-moderation).

| Phase | Outcome | Status |
| --- | --- | --- |
| 1 | Two people can collect shared photos and build separate private projects online. | Implemented locally, hosted verification pending |
| 2 | Invited groups can run events independently, with support and moderation. | Planned |
| 3 | The public website can take payments, export books and handle expiring events. | Planned |
| 4 | iOS and Android share accounts, purchases and projects with the web app. | Planned after web validation |

This is the single phase sequence for Snapestry. The plans and retention brief described payment work as its own second step. That work is **Task 3.1** in the product roadmap. The [product specification](scrapbooking-app-v1-specification.md) owns pricing, limits, privacy and retention rules. Use the [status checklist](CURRENT-STATE.md) for deployment and test evidence.

## Phase 1 — Online foundation

- [x] **1.1 · Database and privacy.** Supabase schema, row-level security, event roles, private preferences and projects, and rollback tests.
- [x] **1.2 · Plans and entitlements.** Cloud Free, Trip Pass, Big Event Pass and Snapestry+ rules. The latest implementation covers active slots, monthly upgrades, retention, free editing, watermark decisions and beta access.
- [x] **1.3 · Photo storage.** Private R2, signed uploads and reads, atomic capacity reservations, metadata stripping, JPEG limits, measured byte totals and protection for snapshot references.
- [x] **1.4 · Cloud client and phone UX.** Email sign-in, QR uploads, event and claim codes, map picker, mobile framing, guest deletion, private projects, recovery, snapshots and ZIP downloads.
- [ ] **Hosted acceptance.** Follow [the checklist](CURRENT-STATE.md). Confirm real sessions, privacy, retry without duplicates, measured uploads and two independent private exports. Record the result before marking this phase complete.

## Phase 2 — Private web beta

### Task 2.1 Admin and moderation

- [ ] Protect `/admin` and every admin operation. Verify the signed-in identity against `admin_users` in the Edge Function. Exclude user-editable profile flags from authorization. Test unauthenticated, ordinary member, host and admin requests directly.
- [ ] **Reports and moderation** — Review reported photos through short-lived URLs. Support dismissal, photo removal and suspension. Define how safety removals affect frozen copies and recovery before implementing permanent deletion. Protect unrelated private projects.
- [ ] **Preset publisher** — Publish, unpublish and label reusable layouts from the editor. Keep sample photos and personal content out of published layouts. Keep the core editor free. Confirm which curated presets, if any, require Plus.
- [ ] **Feedback and print interest** — Collect feedback and bug reports, and display recorded print interest.
- [ ] **Usage and costs** — Show users, weekly events, photos, active subscriptions and storage. Distinguish measured display bytes, missing measurements, thumbnails and objects retained solely by snapshots.

### Task 2.2 Recovery and beta experience

- [ ] Define who may restore photos, how long recovery lasts and how pending deletion affects capacity. Add `deleted_at`, Recently Deleted, restore and permanent deletion. Recheck live, recovery and snapshot references before removing objects. Test deleted covers and mixed-event projects.
- [ ] Complete the hosted account-deletion and host-departure flows in [the specification](scrapbooking-app-v1-specification.md#7-leaving-deletion-and-retention). Decide how a hostless group regains management. Test revoked sessions, ownerless photos and backup restoration.
- [ ] Add skippable onboarding, upload progress and cancellation improvements, duplicate-selection handling, poor-connection recovery and low-resolution crop warnings. Test conflicting draft edits on different devices and long books on small screens.
- [ ] Check mobile Safari and Android browsers with HEIC files, large batches, map gestures, save/share controls and split ZIPs. Record browser limitations for the native phase.

**Founder work** — Connect the chosen domain, support inbox and transactional email service. Check delivery, storage alerts and backups. Grant the first admin through a trusted database operation. Provide privacy information and a reporting route. Invite roughly 20–30 testers across two or three events. Try two or three new presets. Observe invite completion, uploads, saved and reopened projects, exports and support requests without collecting private page contents.

**Ready for public launch work when** hosts can run an event without coaching, members can recover their work, moderation is usable and the hosted privacy checks still pass.

## Phase 3 — Public web launch

### Task 3.1 Stripe payments

- [ ] Implement checkout for the [current plan ladder](scrapbooking-app-v1-specification.md#3-plans-and-entitlements), including Trip credit toward Big Event. Confirm who may buy a pass, direct paid creation and refund handling. Support eligible Apple Pay and Google Pay flows.
- [ ] Verify webhook signatures and process each transaction once. Record receipts, update the event tier and expiry, and sync subscription periods. Keep the existing monthly upgrade lock. Test duplicate and delayed deliveries, cancellation, failed payment, refunds and restoration.
- [ ] Add subscription management, renewal and cancellation disclosures and the required purchase consent for each target market after review. Check that ending a subscription preserves upgraded events and saved projects.
- [ ] Test in Stripe’s sandbox with both pre-beta flags off. Keep the flags aligned when switching production to normal entitlements.

### Task 3.2 PDF export and scheduled retention

- [ ] Export whole books as multi-page PDFs. Verify order, crops, font rendering, exclusions, watermark rules and memory use alongside existing JPEG exports.
- [ ] Send expiry warnings at 90, 30 and 7 days. Recheck extensions before each notice. Respect the grace window and check every retained reference before a purge. Rehearse with disposable data, including a renewed event and a snapshot that outlives its parent.
- [ ] Review [renewal and archive proposals](scrapbooking-app-v1-specification.md#renewal-proposals) before building renewal screens or billing. Confirm duration, size boundaries and treatment of snapshots and storage over 50 GB.

**Founder work** — Review name availability, privacy and data protection, online safety, tax, digital purchase terms and subscription requirements for the launch markets. Confirm current obligations and costs. Configure Stripe products, email reminders and the customer portal. Publish terms, privacy, pricing, support and marketing pages. Test monitoring, error reporting, recovery and a staged rollout.

**Ready to launch when** a real user can sign up, invite, contribute, pay, restore access, export and get support. Verify that billing retries cannot grant duplicate upgrades and retention jobs cannot remove content still in use.

## Phase 4 — Native iOS and Android

### Task 4.1 Expo and native services

- [ ] Connect [the Expo shell](../mobile/app/index.tsx) to the same Supabase accounts, private R2 objects, event rules and project data. Add Apple and Google sign-in, invitation deep links and transactional notifications.
- [ ] Use system photo pickers, HEIC conversion and a durable foreground upload queue. Test permission refusal, device maps, native gestures, memory pressure, camera roll saves and share sheets on physical iOS and Android devices.
- [ ] Integrate RevenueCat and verified purchase updates with the same account and event entitlements as Stripe. Exercise sandbox purchases, localized prices, restores and cross-platform access.

**Founder work** — Set up developer accounts and store products once web usage warrants them. Check current store testing requirements, recruit testers, prepare screenshots and privacy forms, and supply separate review data with two populated events and a viewer PIN.

**Ready for release when** the two-phone journey works across web and native clients, including denied permissions, interrupted uploads, purchase recovery and private edits.

## Working with Codex

Use task numbers from this page. Keep strict TypeScript, protect the offline demo in `src/local.ts` and keep service keys and R2 credentials on the server. For implementation work, run `npm.cmd run verify` and `npm.cmd run build:cloud`. Add rollback tests for database changes. Distinguish tests run locally from live checks that still need evidence.

> Read instructions/ROADMAP.md, instructions/scrapbooking-app-v1-specification.md and instructions/CURRENT-STATE.md. Implement Task 2.1 only. Preserve the offline demo, test server-side admin permissions and update the status checklist with the results and any deployment steps.

> Review Task 2.2 against the current specification. Identify missing behaviour, privacy risks and untested recovery cases. Report the evidence for each finding.

## Later ideas

Physical ordering and fulfilment, assisted layouts, animated books, video, annual recaps, translations and uploads while the app is closed remain outside the current release. Collaborative editing would require a separate decision about sharing private work.
