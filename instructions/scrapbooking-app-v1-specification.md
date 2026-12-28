# Snapestry product specification

**25 December 2026 · Mobile-first web app · English interface for an international audience**

Friends collect photos in invite-only events. Each person makes their own books and posts from the shared collection. See the [roadmap](ROADMAP.md) for delivery order and the [current state](CURRENT-STATE.md) for release evidence. These rules govern the cloud product. The standalone demo retains its own simulated plans and sign-in.

## 1. Identity and navigation

Use warm paper, analogue photography, restrained handwritten details and clear controls. Keep texture behind the interface. Respect phone safe areas, avoid unintended sideways scrolling and keep touch targets clear. Dark mode changes the interface while preserving the paper, colours and fonts in projects and exports.

Home opens on a map of the member’s events. Keep List, date range, New event and the project library accessible. Keep **Sign in** visible to signed-out visitors, including people using an invitation.

## 2. Sharing and permissions

**Photos are the only shared creative content.** Members also see the event details, location, roster, roles, limits and event code needed to participate. Favourites, excluded photos, pin choices, covers, captions, crop settings, layouts, drafts, projects and snapshots belong to their owner. The host has no access to another person’s private work. Sharing an export requires the owner’s action.

| Action | Host | Contributor | Viewer | QR guest |
| --- | --- | --- | --- | --- |
| Browse the gallery, save a single photo, make a private project | Yes | Yes | Yes | No |
| Upload while open and within allowance | Yes | Yes | No | Yes |
| Delete a live photo | Any | Own | Own earlier uploads | Own from a valid session |
| Edit event details, manage roles, close or reopen, manage invite credentials | Yes | No | No | No |
| ZIP download or private snapshot | If entitled | If entitled | If entitled | No |

Enforce membership and owner access in Supabase. Keep email addresses, PIN hashes, guest proofs, storage keys and privileged credentials private. No public feed, people search or automatic publishing. Never include personal project activity in event notifications.

## 3. Plans and entitlements

These are the reference prices and implemented cloud limits. Billing is planned in [Task 3.1](ROADMAP.md#task-31-stripe-payments).

| Event tier | Price | Photos | Uploaders | Retention | ZIP and snapshots for all signed-in members |
| --- | --- | ---: | ---: | --- | --- |
| Free · `free` | £0 | 30 | 6 | 2 years | No |
| Trip Pass · `trip` | £1.99 once | 150 | 12 | 5 years | No |
| Big Event Pass · `event` | £10 once | 500 | Unlimited | 10 years | Yes |
| Snapestry+ upgraded event · `plus` | One monthly upgrade from an £18/year subscription | 500 | Unlimited | 10 years | Yes |

- **Free slots.** Each creator has two active Free events. Past memories and closed Free events count. Joining someone else’s event does not. Upgraded, expired and archived events release a slot. Moving into a new month does not refill these slots.
- **Seats.** Uploaders include the host, contributors and admitted QR guests. Free also has two viewer seats. Paid events have unlimited viewers. A preview consumes no seat. Enforce limits when admitting a member, changing a role and accepting uploads.
- **Upgrades.** Trip to Big Event costs £8.01 after credit. Upgrades set the tier’s total capacity and extend retention without shortening an existing longer term. Legacy events keep larger allowances and longer dates. A purchaser leaving does not remove an event upgrade.
- **Accounts.** Account tiers are Free and Snapestry+. An active subscriber has a future `plus_period_end`. Each UTC month provides one upgrade for creation or a hosted Free event. Unused upgrades expire. Ending Plus preserves upgraded events and saved work.
- **Editing.** Opening, editing and saving scrapbooks and posts are free, including during open uploads. A paid event is never required to use the page editor.
- **Exports.** Active subscribers can export any project without a watermark. Otherwise every included photo placed in the project must come from a paid event. Recheck all pages, Polaroids and film frames after replacement, exclusion or removal. Unused event selections do not count. A Free photo in a mixed book or post means a subtle watermark across the export. Explain this before export. Empty projects with no placed photos also receive a watermark outside Plus or preview access.
- **Downloads.** Active subscribers can use ZIPs and snapshots across all their events. Other members receive these perks through Big Event and Snapestry+ upgraded events. Single-photo saving remains available to every signed-in member.
- **Pre-beta.** Pair `VITE_PRE_BETA=true` with `PRE_BETA=true` on the server. Grant clean exports, ZIPs, snapshots and unlimited active Free slots. Keep per-event limits and role checks. Preview access neither creates a paid subscription nor issues a monthly upgrade. Keep checkout hidden.

Use [the entitlement helpers](../src/lib/entitlements.ts) and [migration 008](../supabase/migrations/20261225000800_plan_foundations.sql) when implementing or testing these rules.

## 4. Accounts, locations and invitations

### Sign-in and codes

Use one email flow for new and returning members. Support numeric input and one-time-code autofill. New members choose a display name and accept the terms. Allow an avatar, profile edits and sign-out. Offer a skippable past-memory flow using the normal Free slot rules.

| Credential | Purpose |
| --- | --- |
| Six-digit email code | Verify an account. Invitations share a budget of 30 email-code requests per event per rolling 15 minutes. QR uploads require no email. |
| Contributor QR or `/e/<token>` | Open the guest uploader directly without an event PIN. The host can pause, resume or replace the contributor link. |
| Viewer link and four-digit PIN | Admit a signed-in viewer without upload rights. Only the host manages the PIN. |
| Eight-digit event code, e.g. `0123 4567` | Join as a signed-in contributor. Accept spaces or hyphens and preserve leading zeros. Repeat joins retain the existing seat and role. Show the code on a taped Polaroid with a copy button and joining instructions. Explain when the contributor seats are full. Members can copy the code. Only the host can regenerate it. |
| Guest claim code, e.g. `SNAPESTRY-ABCD-2345` | Claim previous uploads once from another device. Show it after the first successful upload and offer Copy. |

Limit failed join-code attempts to five per 15 minutes by account and IP. Rate-limit PIN and claim attempts by IP. Store only protected proofs server-side. After sign-in, automatically claim valid guest sessions from the same browser. For either claim path, transfer attribution and convert or merge the original seat atomically. Preserve the remaining allowance, invalidate the proof and prevent duplicate photos.

### Map and event creation

- Frame all personal events without requiring location permission. Offer world and fit-to-events controls, worldwide place labels and US state lines. Group overlapping pins at the current zoom. Keep coordinates anchored while panning. Country browsing must leave city and venue positions intact. Let people select distinct events at the same address.
- Show **Your events** as a collapsible bottom tray with a vertically scrolling grid of Polaroid cards. Show the private cover, title, place and date range. Preserve scroll position. Filter Map and List by inclusive date overlap, with open endpoints, shortcuts and reset.
- In Settings, switch between photo markers and plain pins, adjust marker size and select a private pin image per event. Fall back to an eligible cover when needed.
- Collect title, start date, optional end date and a map pin. Support explicit address or postcode lookup, venue, manual pin placement and optional **Use my location** with a permission-denied fallback. Long-pressing the map offers **Create event here**. Show a mini-map, derive the locality from the selection and keep raw coordinates out of the form. Only members see the saved location.
- Default **Advanced settings** to collapsed, category to General and allocation to Per person. The host can change details, roles and allocation later.

## 5. Photos and uploads

**Per person** divides remaining spaces among current uploaders, giving any remainder to earlier joiners. Recalculate on roster, tier or allocation changes while preserving accepted photos and pending reservations. With nine spaces and four uploaders the split is 3, 2, 2, 2. **Overall** shares one pool in arrival order. A private exclusion never frees capacity.

Support multiple selections, square, portrait and landscape framing, drag and pinch cropping, and batch adjustments. Encode web-sized JPEGs around 1,920 px on the long edge, at most 2,048 px, with a 300 px thumbnail. Aim for 250–350 KB. Reject display JPEGs over **614,400 bytes** with HTTP 413 and a clear message. Strip EXIF and GPS metadata. Never infer an event location from a photo.

Reserve capacity atomically, use short-lived signed URLs for a private bucket, verify staged files and record the exact sanitized display bytes. Maintain event totals on insert and deletion. Keep waiting files private to the uploader, respect Wi-Fi-only preferences, retry safely in the foreground and explain exhausted capacity or revoked access. Avoid an upload countdown.

Explore offers a grid and horizontal browsing. One favourite per event sets the member’s default covers. Exclusions move to the end of Explore and stay out of the owner’s layouts and exports until restored. Clear an invalid favourite, fall back to another eligible image or show an empty state. Reports and blocks hide affected photos for the reporting member. Preserve unrelated edits.

## 6. Projects, exports and snapshots

- **My scrapbook** generates a cover and pages. Support template changes, swaps, framing, captions, fonts and papers. Keep edits when uploads reopen. **Post** starts with up to four included photos, favourite first, with Postcard, Mosaic and Single layouts. Keep drafts and caption suggestions private. Omit precise addresses and postcodes from generated captions.
- **Add events** combines text search, dates, country, attendees and manual selections. Preserve selections across searches. Generated projects append book pages or post slides without rebuilding previous edits.
- **My projects** shows first-page previews and filters for books and posts. **Create new** starts with selected sources, one blank page and an empty caption. Adding sources later leaves pages unchanged. Save named copies, reopen, rename or delete without affecting the events.
- **Page editor** supports photos, Polaroids, horizontal and vertical film strips, shapes, tape, text, fonts, dates, pen and strings attached to photos. Drag, resize, rotate, reorder layers and pages, undo and redo. Support two-finger gestures and desktop handles. Tap a cover or page photo to crop, resize or fit the entire image. Keep framing private and independent across the cover, page placements and individual film frames. Preserve the event original. Replace each frame from its original event. Store references rather than extra image files.
- **View scrapbook** opens a full-window horizontal reader with snapping, page count, touch, wheel and keyboard controls. **Edit scrapbook** reopens the saved work. Export individual pages, stories or all pages as JPEGs in 4:5 or 9:16. The owner decides whether to share. Print interest goes to a waitlist.
- **Saved Snapshots** freezes the visible photo list and event details. The owner can use it after leaving or losing the live event. Reference the original R2 objects. New live uploads and ordinary live deletions leave the snapshot unchanged. ZIP downloads show progress, allow cancellation and split into parts of up to 50 images.

## 7. Leaving, deletion and retention

Leaving or removal ends live access. Accepted photos remain. Warn members before leaving and allow them to remove their own photos. Live deletion returns capacity. Keep objects while a live event, protected grace period or unexpired snapshot still needs them.

**Hosted work to complete in Task 2.2** includes account deletion, host succession and recovery. Prefer the earliest eligible registered contributor as successor. Preserve the event if nobody is eligible and decide how to handle hostless access before launch. Remove personal records on account deletion and clear attribution on retained photos. Show this disclosure before confirmation.

> Your account and personal details will be deleted. Photos you contributed to shared events will remain in those events unless you delete them first.

New events use the retention in section 3 and a **90-day grace period**. Active Free slots end at expiry. A snapshot lasts through the later of its parent expiry and the owner’s active Plus period. Renewals can extend a live snapshot. Legacy snapshots whose parent was already missing at migration retain indefinite access. The [rollout guide](../supabase/PLAN-FOUNDATIONS.md) covers migration and older photo sizes.

**Scheduled work in Task 3.2** includes warnings 90, 30 and 7 days before expiry, soft-lock handling, extension checks and eventual removal after grace. Keep the existing cleanup of abandoned uploads and removed references separate from event expiry.

### Renewal proposals

These options are for review before billing or renewal UI is built.

| Situation | Proposed treatment |
| --- | --- |
| One expiring Free event | Offer the £1.99 Trip Pass with five years and 150 photos. |
| Two or more expiring Free events | Offer £1.99 for a view-only archive of Free events up to 1 GB total. Archived events release active slots. |
| Long-term paid archives | Up to 1 GB at £1.99 for five years, 1–10 GB at £5/year and 10–50 GB at £12/year. Confirm exact boundaries and larger accounts. |
