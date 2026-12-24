# Tuckbook — what’s built

**23 December 2026 · Version 0.1.0 · Local demo**

Tuckbook lets a group collect photos from an event. Each member can turn the shared photos into their own scrapbook or Instagram post. The browser demo supports this journey with sample accounts and local storage. There is no hosted production service or released mobile app.

This is a snapshot of the implementation. See the [roadmap](ROADMAP.md) for future work, the [README](README.md) for setup and the [V1 specification](scrapbooking-app-v1-specification.md) for the original requirements. Section 11 of the specification still lists freeform editing and cross-event projects as future work. Both are in this build.

## How to run it

| Version | How to open it | Where changes live |
| --- | --- | --- |
| Standalone browser demo | Run `Open Tuckbook.cmd` on Windows. It opens `Tuckbook-Demo.htm` in Edge or Chrome, with `Tuckbook.html` as a fallback. | IndexedDB in that browser profile. Keep the same file path and browser. Clearing site data can erase the demo. Invitations rely on the same local storage. |
| Shared local demo | Run `npm.cmd run dev` and open [the local service](http://127.0.0.1:4173) in separate browser profiles. | The Node service stores state in `.local/demo.json`. It listens on loopback by default. This store is separate from the standalone demo. |
| Mobile development project | See [mobile setup](README.md#ios-and-android-project). | An Expo Router shell loads the shared React screens in a WebView. Native builds and device behaviour remain unverified. |

**Use sample data.** The demo trusts the selected identity. Anyone with access can switch profiles. The app separates each profile’s work in its normal screens, but the demo cannot guarantee privacy against someone who controls the browser or service.

## What someone can do today

### Accounts and home

- Try six sample events using Mia as host, Leo as contributor or Ivy as viewer. Switch accounts, try an empty account, edit a display name and avatar, sign out or delete a demo account.
- Try simulated Apple, Google and email sign-in, a demo terms checkbox and the fixed email code `246810`. The settings screen includes a demo clock, reset, developer mode and a simulated purchase restore.
- Browse in English with Tuckbook’s wordmark, icon, warm paper colours, Polaroid cards and light or dark interface. The interface theme leaves project paper and export colours alone.
- Switch between Map and List. Search event names and places, filter by tag and sort by date. The header calendar supports inclusive date overlap, open-ended ranges, quick presets and clearing. The map and list use the same date filter.
- Collapse or expand **Your events** across the bottom of the map. Scroll horizontally through photo cards with title, location and dates. The tray remembers its scroll position when returning from an event.

### Map and locations

- Pan, pinch, use the zoom controls, show the world or fit all events. The bundled atlas includes worldwide country and city labels, borders and US state lines. Geography is approximate.
- Browse grouped pins, preview event photos, open an event, view other events in the country or zoom toward a particular location. Grouping changes with zoom. Each event retains its own coordinates.
- Choose photo markers or plain pins in Settings. Pick a private marker image independently of the event favourite.
- Set a city, country, venue, street address, postcode and coordinates. Select a city suggestion, place a pin manually or explicitly request an online Photon address search. Choosing a search result moves the pin. A typed address alone does not. Event members can see saved location details. The guest upload screen omits them.

### Events, invitations and limits

- Create and edit events with a title, start and optional end date, location, tag and upload allocation. Hosts manage roles, remove members, rotate invitation links or the PIN, and close or reopen uploads.
- Contributor and viewer invitations use separate links and a four-digit PIN. The sample PIN is `2468`. A guest can use a contributor invitation, enter a name and PIN, upload within their allowance, see and delete their own uploads, and claim them with a demo account. Guests do not get the shared gallery, map or private projects.
- Hosts and contributors can upload and simulate buying a pass. Viewers can browse, download and make private projects. Hosts can delete any event photo. Other members can delete their own photos.
- Leaving or removal revokes access while accepted photos remain. When the host leaves, the first eligible registered contributor becomes host. Without a successor, the demo closes uploads and keeps the event until expiry. Account deletion removes the profile and personal work and clears ownership on retained photos.

| Rule | Current demo behaviour |
| --- | --- |
| Event creation | Four free creations per rolling 30 days, plus up to two exempt past memories per account. Another creation can use a simulated pass. |
| Free event | 24 photos, up to four contributors including host and guests, plus two viewers. |
| Full Scrapbook Pass | Simulated £1.99 per pass for the event. One pass gives 120 photos and removes the participant caps. Further passes add 120 photos each. Duplicate transaction IDs are rejected. |
| Per-person allocation | Divide remaining slots among current contributors. Earlier joiners get the remainder. Recalculate on membership or mode changes. Viewers receive no upload slots. |
| Overall allocation | Contributors draw from one shared pool. Deleting a photo frees capacity. Excluding it privately does not. |
| Retention | Demo events expire after five years. A pass resets the expiry. The demo checks for a 30-day warning and expired events when it runs its cleanup logic. |

### Photos and Explore

- Select one or several photos. Frame as square, portrait or landscape, adjust the crop and apply it to one image or the batch. The browser creates a compressed JPEG and thumbnail. Format support depends on the browser.
- A foreground IndexedDB upload queue survives reloads. It supports Wi-Fi-only uploads, retry and removal. It waits while offline or hidden. Wi-Fi-only uploads may wait if the device cannot identify the connection. Upload retries reuse photo IDs.
- Browse a grid or horizontal swipe view, open a photo, move between photos and download individual images.
- Pick one favourite per event for the default cover. Exclude or re-include photos. Exclusions move to the end of Explore and stay out of that member’s automatic layouts and photo selections.
- Report a photo or block a member. The demo records reports locally and filters affected photos for the reporting or blocking profile. There is no staffed moderation service.

### Scrapbooks and posts

| Entry point | What happens |
| --- | --- |
| **My scrapbook** inside an event | Generate a cover and pages. Swipe or use arrows. The standard scrapbook controls open after the host first closes uploads and stay available after reopening. Swap photos, adjust framing and add photo or page captions. Classic grid and Polaroids are basic templates. Film strip, Editorial, paper colours and title fonts use a pass. |
| **Post** inside an event | Generate a 4:5 image using Postcard, Mosaic or Single. Start with the favourite, choose up to four included photos, edit or cycle through local caption suggestions, copy the caption and save or share the image where supported. Publishing on Instagram is manual. |
| **Add events** inside either tab | Combine a date range, country, attendee and text search. Select individual events or all matches across searches. Generated books include each event’s cover and pages. Generated posts start with one slide per event. Adding events appends pages without rebuilding previous edits. |
| **Book icon → My projects → Create new** | Choose Scrapbook or Post and select eligible events. Start with one blank page. Adding events supplies more photos and dates. **+ Page** inserts another blank page after the current page. |
| **My projects** | Browse private saved work with first-page previews and All, Scrapbooks and Posts filters. Reopen, rename, edit or delete projects. Selecting a saved scrapbook reveals **View scrapbook** and **Edit scrapbook**. Saved posts open in the editor. |

**Reading.** View scrapbook opens a full-window, read-only horizontal reader with page snapping, a counter, touch, wheel, arrow buttons and keyboard navigation. Tapping a page toggles the controls.

**Editing.** Add photos, Polaroids, horizontal or vertical film strips, text, fonts, dates, tape, shapes, freehand pen marks and strings pinned to photos. Drag, pinch, rotate, resize, adjust colours, move layers to the front or back, undo and redo. Tap a photo or film frame to replace it from its source event. Change paper colour, move a page earlier or delete it.

**Access.** Manual editing requires paid source events. Generated projects can include locked free pages. Developer mode unlocks free events for testing and lets that profile save private layout presets. Applying a preset fills photo slots and event fields from the destination event while retaining custom text and artwork.

**Saving.** Per-event choices and post drafts persist locally. Named projects use **Save project** and warn before discarding unsaved edits through the editor’s close control. Full project autosave, crash recovery and cloud sync remain open. Layouts reference photos by ID. Removing access or excluding a photo removes the affected references from the member’s available project data.

**Exporting.** Save individual pages or sets of JPEGs. Portrait exports use 4:5, with 9:16 story output available in the editor. Standard portrait output is 1080 × 1350. Eligible HD output is 2160 × 2700. A post carries a Tuckbook watermark unless at least one slide contains an included photo from a paid event. One qualifying photo removes it across that post. Selecting the event alone does not qualify. Scrapbooks retain their separate page-based pass rules. Whole-book PDF and physical ordering are unavailable. Print interest is recorded locally.

## Implementation and verification

- [React screens](src/main.tsx), [demo actions](src/domain.ts), [local storage](src/local.ts) and [local service](server.mjs) use TypeScript, React, Vite and Node. [The standalone build script](scripts/standalone.mjs) embeds the sample photos and produces both browser files.
- [The project library](src/Library.tsx), [editor](src/Workshop.tsx), [gesture handling](src/CanvasEditor.tsx), [reader](src/Reader.tsx) and [renderer](src/art.ts) share the same project and page data.
- [The Expo shell](mobile/app/index.tsx) contains device map, image selection and conversion, connectivity, file sharing and camera-roll bridges. Mobile dependencies, device permissions, simulator builds and physical iOS and Android behaviour have not been verified.
- The demo includes local notifications, purchase and restore screens, guest sessions and an account switcher. Production authentication, verified purchases, remote photo storage, cross-device invitations, scheduled cloud cleanup, email and push delivery are still outstanding.

### Verification record

On 23 December 2026 the shared TypeScript check, all 13 domain tests and all 11 browser test scripts passed against the workspace and existing browser builds. Coverage includes roles and limits, local persistence, guest flows, queue recovery, maps, dates, the event tray, JPEG output, watermark changes, private projects, presets, simulated touch gestures and the scrapbook reader.

Use `npm.cmd run verify` to rebuild the browser outputs and run the automated suite. The browser tests use the real standalone file or a routed demo dispatcher. Live HTTP transport, external address search, production services and native phones are outside that coverage.
