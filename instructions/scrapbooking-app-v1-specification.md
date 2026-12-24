# Tuckbook — V1 product and build specification

Build a private, invite-only scrapbooking app for iOS and Android. Friends contribute photos to an event through the app or a lightweight web uploader. Each app member explores those photos on a world map and makes a personal scrapbook for export.

Build the working local demo first. Use strict TypeScript and modular code. Keep V2 features out of V1. Section 10 identifies provisional decisions so they can be reviewed separately from confirmed requirements.

## 1. Identity and audience

- Launch internationally with an English-only interface. Display the local store price for purchases. The UK reference price is £1.99.
- Develop Tuckbook’s original wordmark, app icon and design system. Combine a clean, modern interface with warm analogue photography, subtle paper textures and occasional handwritten accents. Keep navigation, counters and controls easy to read and let photography dominate.
- Support light and dark modes. Changing the interface theme preserves each scrapbook’s chosen paper, font, colours and exported appearance.

## 2. What people share

**Photos are the only shared creative content.** Members see the same event photos, subject to safety filters. Event details, membership, roles, limits and upgrade status are shared as needed to run the event. Invite credentials and management controls are restricted to the host.

Each member privately owns their favourite, exclusions, cover, scrapbook, captions, page order, crops, fonts and background choices. Even the host cannot inspect another member’s choices. Never publish these choices in the event, notifications or activity counts. Sharing an export is an explicit action by its owner.

| Capability | Host | App contributor | App viewer | Web guest |
| --- | --- | --- | --- | --- |
| Browse event photos, download individual photos and make a personal scrapbook | Yes | Yes | Yes | No |
| Upload while open, within allowance | Yes | Yes | No | Yes |
| Buy a pass for the event | Yes | Yes | No | No |
| Delete photos | Any | Own | Own prior uploads | Own from verified session |
| Invite, edit event, manage members, close or reopen uploads | Yes | No | No | No |

No public feeds, user search or algorithmic discovery. Store each compressed image and thumbnail once. Private layouts reference photo IDs and never duplicate shared image files.

## 3. Event limits and purchases

### Creation and membership

- Each user can create four free events in a rolling 30-day period. Count creations even if an event later disappears or the creator leaves. Joining events does not consume this allowance.
- Up to two past memories created during onboarding are exempt. The exemption applies once per account. These events use the normal free photo and participant limits and can receive invitations and upgrades later.
- Once the allowance is exhausted, the same Full Scrapbook Pass creates a new upgraded event directly. Do not charge twice or create a free event on failed payment.
- A free event admits four contributors **including the host and web guests**, plus two viewers. Enforce limits at join and role change. Upgraded events allow unlimited contributors and viewers.

### Full Scrapbook Pass

Any app contributor, including the host, can buy a one-off, stackable pass for the whole event. Benefits remain with the event when the purchaser leaves.

| Passes on this event | Total photos | Templates and exports |
| --- | ---: | --- |
| 0 | 24 | 1–2 basic templates, standard downloads, subtle Tuckbook watermark on social exports |
| 1 | 120 | All templates, custom fonts and backgrounds, HD downloads, watermark-free exports |
| 2 | 240 | Same premium benefits |
| 3 | 360 | Same premium benefits |

The first pass raises the total from 24 to 120. Each subsequent pass adds 120. With one or more passes, the limit is `120 × pass count`. Show the resulting total before purchase. Verify purchases server-side and process each store transaction once, including retries and restores.

### Upload allocation

The host selects a mode at creation and can change it later.

- **Per person (default).** Divide remaining spaces equally among all active contributors, including the host and web guests. Allocate one extra space to each of the earliest joiners until the remainder is exhausted. Viewers receive none.
- Recalculate from the remaining pool when contributors join, leave, are removed or change roles, or when switching into this mode. Preserve every accepted photo. Count photos retained from former members against the event total. Previous uploads do not reduce a contributor’s share of the newly divided spaces.
- Between recalculations each upload consumes one of the uploader’s allocated spaces. Avoid recalculating after every upload. For example, if the host has uploaded 15 of 24 photos when three others join, the nine remaining spaces split **3, 2, 2, 2** in join order, including three more for the host.
- **Overall.** All contributors draw from the same remaining pool, first come, first served.
- Enforce both event and personal limits atomically across app and web. Account for pending upload reservations, release failed or expired reservations and prevent retries from counting twice. A private exclusion never frees a slot.

## 4. Sign-in, map and event creation

### Onboarding and profile

- Offer Apple, Google and email verification codes. Collect Terms/EULA acceptance at signup. Allow editing the display name and profile photo.
- Offer the skippable prompt “Add up to 2 past memories from your camera roll to start your map”. Each memory starts as a personal event. Collect its date and location explicitly. The host can invite friends later.

### World map and list

- Put **Your events** across the bottom of Map view. Tap its heading or swipe the header vertically to collapse or expand it. Swipe horizontally through Polaroid-style event cards showing the personal cover photo, then title, location and date range beneath it. Return to the same scroll position after opening an event. Keep the full List view separate.

- Place a date-range selector beside Map/List. Filter both views using inclusive overlap with each event’s dates. Allow either endpoint to be blank, provide date shortcuts and restore all dates on reset.

- Show country and city names worldwide on both desktop and mobile, including the location picker. Keep labels readable at different zoom levels and avoid covering event pins. Provide separate controls for the full world and all personal events.

- Open the full-screen map framed around all the signed-in user’s events, without requiring current location access. Provide a Map/List toggle and floating `+` button. An empty map offers event creation.
- Group pins only when they overlap at the current zoom. A matching country or city alone never merges locations. Centre a group on its geographic bounds, independent of date order. Adding a Madrid event must leave Barcelona events in Barcelona. Offer “All events in Spain” in the preview for country-wide browsing without relocating pins. Zooming in separates nearby venues.
- Tapping a group opens its photos and matching events with an option to zoom further. Keep distinct events at the same venue individually selectable. Tapping an event opens its preview card, then Event Explore. Group browsing never combines events into a scrapbook.
- Keep markers anchored to geographic coordinates through pan and zoom. Group overlapping events without shifting their pins. Support touch, mouse wheel and zoom controls.
- In account settings, switch between photos and plain pins. A private pin photo can override the event cover for one event on the map. Fall back to the cover when the chosen photo is no longer eligible.
- Default to city-level precision. The host can enter a street address, postcode, venue or precise coordinates. Show who can see the location before saving. Share it with app members only and omit location information from guest upload responses. Never extract GPS from photos. Only contact an external geocoder on an explicit search.
- Use the current member’s cover on their event cards, list entries and previews.

### Create, edit and invite

- Collect title, start date, optional end date on or after the start, country, city, optional neighbourhood, venue, street address and postcode, category and cap mode. Support location autocomplete or a map selection at the permitted precision. Categories are Trip, Holiday, Birthday, Night Out, Family and Other.
- Only the host can edit event details or allocation mode, remove members, change contributor/viewer roles, issue invitations and regenerate links or the four-digit event PIN.
- Provide separate contributor and viewer links through the native share sheet with the PIN. Bind the role to the invitation on the server. Regeneration invalidates the replaced credentials. Verify the PIN before admitting a member and rate-limit attempts. A viewer link cannot grant upload access.

## 5. Event Explore and uploads

### Browsing and personal choices

- Show title, date range, location, event counter (for example, 14 / 24), personal allowance where applicable and a purchase button for eligible members.
- Offer a grid and a horizontally swipeable photo viewer. Opening a grid photo starts the viewer at that photo. Offer individual photo downloads to all app members, including viewers.
- **Favourite** selects up to one photo per member per event. Selecting another replaces the previous choice. Use it for both the member’s event cover and the front cover of their scrapbook. Include the event title, date and location on the scrapbook cover.
- **Exclude** removes a photo from that member’s entire scrapbook, including cover, automatic layouts and exports. Move it to the bottom of their Explore grid and end of the horizontal sequence. Keep it accessible for re-inclusion. Everyone else’s experience remains unchanged.
- If the favourite becomes excluded, deleted or hidden, clear it and use an eligible cover photo. If no eligible photos remain, show an empty state. Never silently re-include excluded photos.

### Mobile upload and offline queue

1. Pick one or more images using the native system picker. Never request `READ_MEDIA_IMAGES` or `READ_CONTACTS`.
2. Crop or frame each image as square (1:1), portrait (3:4) or landscape (4:3).
3. Convert HEIC as needed, strip EXIF, compress to JPEG/WebP with a maximum long edge of 2048 px and target size around 1.5 MB, and create a 300 px thumbnail.
4. Persist processed files in the app document directory and queue metadata locally. Display “Waiting to upload” on queued photos, visible only to the uploader.
5. Sync in the foreground when online. Respect “Upload on Wi-Fi only” (off by default). Upload via presigned URLs and remove the queued local copy after confirmation.
6. Recheck membership, event status and capacity at sync. Pause blocked items and explain why. Distinguish a personal allowance being exhausted from a full event. When full, offer the next valid upgrade total or removal from the queue. Never silently discard unsent files.

### Web guest uploader

- Serve a mobile-friendly page at `https://<domain>/e/[invite_code]`. A contributor invite requires a display name and four-digit PIN. Viewer invites direct people to the app.
- Create a persistent, event-scoped guest identity. Returning in the same verified browser reuses the existing slot. A display name alone never proves ownership.
- Display available spaces, apply the same framing, compression and metadata removal in the browser and upload directly to R2. Allow deletion of the guest’s own uploads from the verified browser session.
- Allow a guest who registers to claim their contributions using proof of that session. Transfer attribution and membership without copying files, counting a second seat or resetting the allowance. Invalidate the claimed guest credentials.
- No web access to other members’ photos, the map or scrapbooks. After upload show “Photos added! Download the app to view the finished scrapbook and map” with App Store and Google Play links.

## 6. Personal scrapbooks and exports

- While uploads are open, generate a private preview for each app member using their eligible photos. Favourites and exclusions work immediately. See section 10 for editing timing.
- The host confirms closure in a modal. Stop uploads and initialise a private, editable layout for each app member, including viewers. Never create a shared editable layout.
- Present the cover and pages as a horizontally swipeable carousel with subtle paper transitions. Automatically arrange photos using 3–5 polished fixed templates, such as Classic Grid, Polaroid Stack, Film Strip and Editorial Spread. Clearly identify locked premium options.
- Allow template switching, tapping two photos to swap slots, panning to re-centre within a fixed frame, adding short personal captions to photos or pages, and selecting available background colours and title fonts. Save edits privately.
- Hosts can reopen uploads. Append new eligible photos to the end of existing personal layouts without overwriting edits, captions or exclusions. Closing again must preserve existing work.
- Add **Post** beside **Explore** and **My scrapbook** in every event. Generate a private 4:5 Instagram image from up to four included photos, with the member’s favourite first by default. Offer Postcard, Mosaic and Single layouts, manual photo selection and editable caption suggestions. Save each member’s draft privately. Omit exact address and postcode fields. Let the member copy the caption and save or share the image. Publishing on Instagram is a separate action by the member.
- Render selected pages at 4:5 for posts or 9:16 for stories and TikTok. Apply the event’s watermark and quality rules. Offer the native share sheet and save to camera roll. Exports include only the exporting member’s choices.
- “Order Printed Book” opens a “Coming soon — notify me” modal. Log confirmed interest in the print waitlist.

### 6.1 Private projects

- Put a scrapbook button beside **New event** in the home header. Open **My projects** with first-page previews and filters for **All**, **Scrapbooks** and **Posts**. Show the same private saved projects as the event tabs.
- Selecting a saved scrapbook reveals **View scrapbook** and **Edit scrapbook** on its card. View opens a full-window, read-only reader. Fit each complete page to the screen, scroll horizontally and snap to one page at a time. Show the page count and support touch, trackpad, wheel, arrow buttons and keyboard navigation. Tapping a page toggles the controls. Edit opens the existing private project.
- Apply a Tuckbook watermark to every page of a post unless at least one page contains an included photo from a paid event. Check actual photo placements across the whole carousel, including film frames and Polaroids. Recheck previews and exports when a qualifying photo is removed, excluded or no longer accessible. Merely selecting a paid event does not qualify. Keep scrapbook watermark and resolution rules unchanged.
- From **Create new**, choose **Scrapbook** or **Post**, select eligible events and start with one blank page. Keep the caption empty. The selected events supply photos and dates. Adding more events to these projects never generates pages. Use **+ Page** to insert a blank page after the current one, then save and reopen the project to continue.
- From either **My scrapbook** or **Post**, offer **Add events**, **Page editor** and **My projects**. Save named, independent copies. The library includes the member’s saved work across all events. Reopen and edit a project or delete it without changing the source events or anyone else’s work.
- Support manual search, inclusive date overlap, country, and other attendees. Combine filters, select all matches and keep individual selections across searches. Append more events later without rebuilding edited pages. Projects created from the event tabs start with each event’s cover and pages for scrapbooks, or one slide per event and an editable caption for Instagram carousels.
- Apply the manual editor entitlement per page. Free events can be included as generated pages. A paid page can use photos from other paid events in the project. Only allow replacement photos from the original frame’s event. Recheck membership, exclusions, blocks, reports and deletion when opening, saving and exporting. Keep only photo references in projects.
- Support photos, Polaroids, individual frames in horizontal and vertical film strips, shapes, tape, typed text, fonts, dates, a freehand pen, and strings attached to photos. Support drag, pinch, rotation, desktop handles, layer order, paper colour, undo and redo. Allow blank pages, moving pages and removing pages. Export individual pages, stories or all pages as JPEGs with the applicable event quality and watermark.
- **Developer mode** in the local demo settings lets the current account edit free events and save private page presets. Apply a preset using the destination event’s photos and event fields. Keep custom text, drawings and layout. Keep this switch out of production.

## 7. Leaving, deletion and retention

- **Leaving or removal.** Revoke event access and keep contributed photos. Before voluntary departure, explain this and give the member a chance to delete their own photos first. Reallocate remaining spaces.
- **Host departure.** Transfer ownership to the earliest remaining eligible app contributor by `joined_at`, skipping viewers. No host control may permanently delete an entire event. See section 10 for the case with no successor.
- **Photo deletion.** A host can delete any event photo. Uploaders can delete their own. Remove deleted images and thumbnails from storage, invalidate references in all layouts and covers, and free capacity. Preserve unrelated edits.
- **Account deletion.** Provide deletion in Settings. Apply host succession, remove the auth account, profile, personal layouts, preferences and other personal data. Set `uploaded_by` to null on retained shared photos and remove personal attribution. Only the host can delete ownerless photos. Display this exact disclosure before confirmation.

  > Your account and personal details will be deleted. Photos you contributed to shared events will remain in those events unless you delete them first.

- **Event retention.** Set expiry five years after creation. Each verified purchase for that event resets expiry to five years from purchase. Payments on other events have no effect. Warn all registered participants by email and push where available 30 days before expiry. Recheck expiry before deleting the event, its files and dependent records. Cancel obsolete warnings and deletion jobs after an extension.

## 8. Notifications, safety and review

- Support transactional notifications for new members, grouped photo additions, closure, reopening, upgrades and approaching expiry. Do not expose anyone’s personal scrapbook activity.
- Provide **Report Photo** on every photo. Record the report and hide the photo for the reporter. Provide **Block User** on member profiles and photos. Hide blocked content for the blocker, including from covers, layouts and exports. Hidden content stays out of Explore, unlike voluntarily excluded photos.
- Include Terms/EULA acceptance, a visible support email, **Restore Purchases** in Settings and the in-app account deletion flow. Restoring must never grant duplicate passes.
- Prepare a review account with two populated events and a sample PIN so reviewers can exercise the flows solo. Keep review data separate from real user events.

## 9. Implementation and build order

### Phase 1 — Working local demo

No service accounts, domain, store listings or support mailbox are set up yet. Build and test the main experience without production credentials or real charges.

1. Establish the Tuckbook identity, light/dark components and Expo Router navigation. Use typed interfaces for local persistence, identity, map data, file storage, payments and notifications so production adapters can follow.
2. Seed sample photos, multiple local identities and events at different locations and zoom levels. Include an empty-account path, at least one free event and one upgraded event. Make demo data resettable.
3. Implement event creation, map/list browsing, host controls, invitations, joining, guest uploads and claims, the offline queue and allocation rules against local data. Use a local service where needed for shared app/web state.
4. Implement Explore, private preferences, the scrapbook carousel, editing, downloads and exports. Simulate purchases, notification delivery and expiry. Clearly label simulated integrations and keep them out of production builds.
5. Verify with two members of the same event that changing a favourite, exclusion, caption or layout affects only its owner. Test the 24 → 120 → 240 → 360 progression, late joins, simultaneous uploads, guest claims, reopen behaviour, deletion and expiry extensions.

### Phase 2 — Production integrations

- **Mobile.** React Native, Expo, strict TypeScript, `expo-router` and EAS Build for iOS and Android cloud builds and submission from Windows.
- **Auth and database.** Supabase Auth, PostgreSQL, Row Level Security and Edge Functions. Enforce membership, role permissions and owner-only personal records on the server. Never rely on UI visibility for privacy.
- **Storage and web.** Private Cloudflare R2 with short-lived presigned URLs issued by Supabase Edge Functions. Deploy the web uploader using Cloudflare Pages or Expo Web.
- **Map.** `react-native-maps` with Apple Maps on iOS and Google Maps on Android.
- **Images and queue.** `expo-image-picker`, `expo-image-manipulator`, `expo-image` with disk caching, `expo-file-system`, `expo-sqlite` or AsyncStorage, and `@react-native-community/netinfo`.
- **Exports.** `react-native-view-shot` and `expo-sharing`, plus camera roll saving.
- **Purchases.** RevenueCat SDK and a verified webhook to a Supabase Edge Function. Configure international storefront pricing.
- **Release.** Connect transactional email and push, scheduled retention tasks, live support contact, Terms, domain, store links and review fixtures. Verify real authentication, storage permissions, payment sandbox flows and native exports on both platforms.

### High-level Supabase data model

| Record | Essential fields and constraints |
| --- | --- |
| `users` | ID, email, display name, avatar URL, Terms acceptance, creation time. Keep email private. |
| `events` | ID, host, title, `event_date`, optional end date, country code, `location_city`, optional neighbourhood, venue, street address and postcode, permitted coordinates and precision, category tag, cap mode, photo limit, upgrade and closure state, creation and expiry times. |
| `event_creations` | Creator, creation time and kind (free, onboarding or paid). Preserve rolling counts independently of event membership and deletion. |
| `event_invites` | Event, role, unique code, revocation state. Keep the event PIN hash in restricted storage. |
| `event_members` | ID, event, user or guest identity, role, join time and remaining allocation. One active membership per identity per event. |
| `guest_sessions` | Event, guest identity, display name, session token hash and claim/revocation state. |
| `photos` | ID, event, nullable `uploaded_by`, optional guest identity, R2 image and thumbnail keys, aspect ratio and creation time. A verified guest upload is distinguishable from an ownerless photo. |
| `upload_reservations` | Event, member, unique request ID, status and expiry. |
| `event_preferences` and `photo_exclusions` | Private records keyed by user and event. One optional favourite photo ID, an independent pin photo ID, plus a set of excluded photo IDs from the same event. |
| `scrapbook_layouts` | Unique event and non-null user pair, template, background, font, layout JSON with ordered photo IDs, crop offsets and captions, update time. Owner-only access. |
| `event_purchases` | Unique store transaction ID, event, nullable purchaser, verified purchase time and status. Derive pass count and expiry from verified records. |
| `reports`, `blocked_users`, `print_waitlist` | Reporter, photo, reason and timestamp. Blocker and blocked identity. Interested user, event and timestamp. Restrict access to each record appropriately. |
| `notifications` | Private recipient, event, type, grouping or deduplication key, scheduled time and delivery state. |

## 10. Provisional decisions to confirm

These defaults allow the demo to exercise cases that were left open.

- **Scrapbook timing.** Allow private previews before first closure, full personal editing on first closure and continued editing after reopening. Treat past memories as ordinary personal events that can later be shared by invitation.
- **No successor.** The original automatic deletion rule could erase other members’ photos when the host leaves. In the demo, preserve the event until normal expiry and close uploads if no registered contributor can take over. Allow account deletion even in this state. Confirm succession for guest-only or viewer-only events before production.
- **Freed and purchased spaces.** In per-person mode, divide newly added or freed slots among active contributors in join order, retaining unused allocations. Do not reset the whole split on each photo deletion or purchase.

## 11. Out of scope for V1

- Freeform drag-and-drop, stickers and rotation canvas editing.
- Cross-event scrapbook remixing, including themed collections across years.
- Physical print checkout, fulfilment or shipping.
- Uploads while the app is completely closed.
- Marketing push campaigns and translated interfaces.
