# Snapestry

The main Expo app lives in the sibling `Snapestry` repository. This repo contains the backend, the web prototype and a separate build for the future public site. See the [current status and two-phone checklist](instructions/CURRENT-STATE.md).

## Web builds

| Purpose | Command | Output |
| --- | --- | --- |
| Public site preview | `npm.cmd run build:production` | `dist-production/` with four public pages, guest uploads and staff moderation |
| Connected prototype | `npm.cmd run build:prototype` (alias for `build:cloud`) | `dist-cloud/` |
| Local demo | `npm.cmd run build` | `dist/` |

Run `npm.cmd run preview:production` after building. Open http://127.0.0.1:4174 for the information page, then follow the links to `/privacy`, `/support` and `/delete-account`. These pages work without JavaScript or sign-in. The deletion link opens an email draft. Contributor links at `/e/<token>` open the guest uploader. Open http://127.0.0.1:4174/admin for independent staff sign-in.

For a local Cloudflare check, stop the prototype on port 5173 and run `npm.cmd run preview:worker`. Open http://localhost:5173/admin using that exact hostname for the allowed browser origin. Run `npm.cmd run test:worker` in another terminal to check routes without signing in. The preview serves static files locally. Sign-in, moderation and uploads use the configured Supabase project.

See the [release checklist](instructions/CURRENT-STATE.md) for privacy review, account deletion, public settings and hosted tests. Both Wrangler configurations serve only `dist-production/`. Keep the prototype local. For a clean database use `npm.cmd run db:fresh` and follow the [database guide](supabase/README.md).

## Offline demo

The Snapestry demo works offline. On Windows, run **Open Snapestry.cmd**. You can also open **Snapestry.html** in Edge or Chrome. Use the same file, location and browser profile each time. The app includes sample photos and stores changes in the browser’s IndexedDB. Clearing browser storage removes the demo data.

## Try it

Scroll up or down through the **Your events** grid to browse Polaroid cards. Tap its heading or swipe the heading down to collapse it. Tap again or swipe up to expand it. The filter button opens search on smaller screens.

1. Open **Amalfi days**. Select a photo, mark it as your favourite and check the event and scrapbook covers. Exclude a second photo and find it at the end of Explore.
2. Open **My scrapbook**. Turn to a page, try a different template, swap photos, add a caption and export a post or story. The cover and all personal edits belong to the current profile.
3. Open **Barcelona weekend** to try an open, free event. Add a photo, frame it, and use the three-dot menu to close uploads. Buy a simulated pass to see the limit change to 120.
4. Use **Invite** and **Open invitation**. The initial PIN is **2468**. Add photos as a guest, then claim them with a new demo profile. In the standalone file, invitation links only work against the same browser storage on this device.
5. Select the avatar to switch between Mia (host), Leo (contributor) and Ivy (viewer). Try dark mode, the empty-account flow or the simulated clock. Reset demo replaces all demo events and discards queued uploads.
6. Under **Settings → Map pins**, use plain pins or choose a separate photo per event. The choice is private to the current profile. Drag to pan, pinch or scroll to zoom and use the target button to fit all events.
7. To pinpoint an event, enter a street address or postcode in the event editor. **Find address or postcode** sends the location fields to [Photon](https://github.com/komoot/photon/blob/master/docs/api-v1.md) when selected. Choose a result to move the pin. Without an internet connection, enter coordinates or place the pin manually. Typing the address alone leaves the existing pin in place. App members see the saved location. Guest uploads omit it.
8. In the empty account, use **Add up to 2 past memories**. For places outside the offline city list, enter the city and country, then use the map picker or supply approximate coordinates.
9. Use **Settings → Plans & usage** to simulate a subscription. Each account gets two free events per UTC calendar month. Plus (£4.99/year) unlocks manual editing, all templates and fonts, and watermark-free HD exports across events. Pro (£11.99/year) adds two 120-photo event credits per month. An Event Pass (£1.99) upgrades one event for everyone. Switch back to Free to test expiry. Saved projects and upgraded events stay available.

Use sample data. The account switcher intentionally allows anyone with access to the demo to impersonate a member. Sign-in providers, email codes, purchases, restores, notifications and the print interest list are local simulations. The example support address is a placeholder. The atlas is approximate and intended for browsing memories. The browser uses its installed image decoders, so convert HEIC first if your browser cannot open it. Wi-Fi-only uploads wait when network type is unavailable.

## Worldwide atlas

Use the globe button to see the whole world and the target button to return to your events. More names appear as you zoom in. The home map and event editor share the same offline country and city labels. The atlas is generalised, so very small islands, minor settlements and street details may be absent. Camera framing and label collisions affect which names fit on screen.

The offline data in `src/data/` combines the following sources.

- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) boundaries via the [Folium world dataset](https://github.com/python-visualization/folium/blob/main/examples/data/world-countries.json), rounded and converted to SVG paths. Canada uses a simplified outline and the shared US border.
- US state lines are derived from matching edges in [PublicaMundi’s US state polygons](https://github.com/PublicaMundi/MappingAPI/blob/master/data/geojson/us-states.json). The [Natural Earth lake polygons](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_lakes.geojson) supply the Great Lakes. State lines appear as you zoom in and are approximate.
- [SimpleMaps World Cities](https://simplemaps.com/data/world-cities) via [Harry Wang’s city data](https://github.com/harrywang/world-cities), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selected, rounded, deduplicated and combined with additional places.
- [Google DSPL country positions](https://github.com/google/dspl/blob/master/samples/google/canonical/countries.csv), [country and capital locations](https://github.com/katerinaSo/countries_cities_data/blob/main/country-capitals.csv) and [IANA time zone reference locations](https://data.iana.org/time-zones/tzdb/zone.tab), with adjustments for label placement.

## Shared local service

Use Node 22.24.0 for the same runtime as CI. In a fresh checkout run `npm ci` with the tracked lockfile. Use a full Git clone for the historical upgrade test.

- `npm run test:sql` tests the clean database and the historical upgrade path in disposable Postgres. It never connects to Supabase.
- `npm run check:worker` packages the production output with the locked Wrangler CLI, starts a temporary loopback Worker and checks direct routes, assets and 404s. Run `npm run build:production` first. No traffic changes or upload occur.
- [Release checks](.github/workflows/release-checks.yml) run on pull requests or manual dispatch with fixture settings and read-only Git access. They include an npm audit, SQL regressions, browser checks and a Worker packaging dry run. No deployment credentials are required.

```powershell
npm.cmd run dev
```

Open http://127.0.0.1:4173 in two browsers or browser profiles. Use the account switcher to choose different members. This mode stores data in `.local/demo.json`, separate from the standalone file. The server listens on loopback. Keep it local. Anyone who can reach it has demo access. It is unsuitable for deployment or private personal images.

## Historical iOS and Android prototype

`mobile/` contains an Expo Router project with native device maps, image selection and conversion, connectivity signals, file sharing and camera roll saving. A WebView loads the shared React screens from the demo service. Use the extra map control to open the device map. The foreground upload queue uses IndexedDB in the shared screens.

Start the shared service, then use another terminal with registry access.

```powershell
Set-Location mobile
npm.cmd install
npx.cmd expo install --check
npm.cmd run android
```

The Android emulator uses `http://10.0.2.2:4173` and the iOS simulator uses `http://127.0.0.1:4173`. Use `EXPO_PUBLIC_DEMO_URL` for a different trusted development endpoint, without a trailing slash. Use a compatible Expo development client. Device networking, OS permissions and maps require native validation. The mobile dependency installation and simulator builds could not be verified in the offline build environment.

## Build and verification

- `npm.cmd run build` checks strict TypeScript for the shared application and creates `dist/`.
- `npm.cmd run standalone` regenerates Snapestry.html from the same sources and embedded sample photography.
- `npm.cmd test` exercises membership, allocation, purchase and privacy rules.
- `npm.cmd run verify` runs the domain, demo, simulated cloud and production build checks. Run `npm.cmd run test:production` for the isolated build and browser check alone. Playwright requires Chromium. Use `npx.cmd playwright install chromium` if needed or set `CHROME_PATH` to an available executable. Live services are tested separately.

## Release work

The [roadmap](instructions/ROADMAP.md) combines engineering tasks, founder actions and acceptance checks for each phase. Use the [product specification](instructions/scrapbooking-app-v1-specification.md) for current cloud pricing, privacy, invitations and retention. The demo dispatcher and JSON store remain local testing tools.
