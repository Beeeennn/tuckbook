import { launch } from "./launch.mjs";
import assert from "node:assert/strict";
import { build } from "vite";
import { readFileSync, mkdirSync } from "node:fs";
const app = "https://snapestry.test",
  root = "https://cloud.test";
const buildApp = (beta) =>
  build({
    logLevel: "error",
    build: { write: false },
    define: {
      "import.meta.env.VITE_PRE_BETA": JSON.stringify(beta),
      "import.meta.env.VITE_USE_CLOUD": JSON.stringify("true"),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        "sb_publishable_test",
      ),
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(root),
    },
  });
let { output } = await buildApp("TrUe");
let eventOtps = 0;
let review,
  allowAdmin = false,
  blocked = false,
  safetyTest = false;
const browser = await launch();
const userId = crypto.randomUUID(),
  otherId = crypto.randomUUID(),
  viewerId = crypto.randomUUID(),
  eventId = crypto.randomUUID(),
  snapId = crypto.randomUUID(),
  guestId = crypto.randomUUID(),
  links = [crypto.randomUUID(), crypto.randomUUID()],
  pinVersion = crypto.randomUUID();
const errors = [],
  writes = [],
  uploads = new Set();
let delaySign = false,
  rosterFull = false;
let guestToken,
  pin,
  created = false,
  frozen = false,
  paused = false,
  eventCode = "01234567",
  viewerCode = "00451234",
  joined = 0,
  manual = false,
  claimed = false,
  count = 0,
  project,
  guestRegistered = false,
  attempts = 0;
const jpeg = readFileSync("public/photos/0.jpg");
async function profile(who, email, onboarding = false) {
  let details,
    verified = false;
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  let dark = false,
    watching = false,
    registered = !onboarding && (who === userId || who === viewerId),
    issued = false;
  const separate = who === "second-guest";
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const headers = {
      "access-control-allow-origin": app,
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST,GET,PUT,DELETE,OPTIONS",
    };
    const json = (body, status = 200) =>
      route.fulfill({ json: body, headers, status });
    try {
      if (url.origin === app) {
        if (/^\/photos\/\d+\.jpg$/.test(path))
          return route.fulfill({
            body: readFileSync("public" + path),
            contentType: "image/jpeg",
          });
        if (path === "/icon.svg")
          return route.fulfill({
            body: readFileSync("public/icon.svg"),
            contentType: "image/svg+xml",
          });
        const file = output.find(
          (f) =>
            f.fileName ===
            (path.startsWith("/assets/") ? path.slice(1) : "index.html"),
        );
        return route.fulfill({
          body:
            file.code ||
            (typeof file.source === "string"
              ? file.source
              : Buffer.from(file.source)),
          contentType: path.endsWith(".jpg")
            ? "image/jpeg"
            : path.endsWith(".js")
              ? "text/javascript"
              : path.endsWith(".css")
                ? "text/css"
                : "text/html",
        });
      }
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      const h = req.headers();
      if (url.origin === "https://storage.test") {
        assert(!h.authorization && !h.apikey && !h["x-guest-token"]);
        if (req.method() === "PUT") {
          assert.equal(h["if-none-match"], "*");
          assert.equal(h["content-type"], "image/jpeg");
          if (!onboarding && path === "/thumb" && attempts === 1)
            return json({}, 503);
          const exists = uploads.has(path);
          uploads.add(path);
          return json({}, exists ? 412 : 200);
        }
        return route.fulfill({
          body: jpeg,
          headers,
          contentType: "image/jpeg",
        });
      }
      if (url.hostname === "photon.komoot.io")
        return json({
          features: [
            {
              geometry: { coordinates: [-0.13, 51.5] },
              properties: {
                city: "London",
                country: "United Kingdom",
                postcode: "SW1A 1AA",
              },
            },
          ],
        });
      assert.equal(url.origin, root);
      assert.equal(h.apikey, "sb_publishable_test");
      const data = req.postDataJSON();
      if (data.action === "eventOtp") {
        assert.equal(data.inviteCode, links[0]);
        assert.equal(data.email, email);
        eventOtps++;
        return json({ sent: true });
      }
      if (path === "/auth/v1/otp") {
        assert.equal(data.email, email);
        return json({});
      }
      if (path === "/auth/v1/verify") {
        assert.equal(data.type, "email");
        assert.equal(data.token, "012345");
        verified = true;
        return json({
          user: { id: who, email },
          access_token: who,
          refresh_token: "refresh",
          expires_in: 3600,
        });
      }
      if (path === "/rest/v1/rpc/snapestry_view") {
        assert.equal(h.authorization, "Bearer " + who);
        if (!registered) return json(null);
        return json({
          now: Date.now(),
          user: {
            id: who,
            name: "Tester",
            dark,
            avatar: "",
            created: [],
            past: 0,
            blocked: [],
            hidden: [],
            notifications: [],
            subscriptionTier: "free",
            subscriptionExpiresAt: "2099-05-01",
            projects: project && who === userId ? [project] : [],
          },
          events:
            created && (who === userId || claimed || watching)
              ? [
                  {
                    id: eventId,
                    joinCode: watching ? undefined : eventCode,
                    viewerCode:
                      who === userId && !onboarding ? viewerCode : undefined,
                    invitePaused: paused,
                    title: "Cloud trip",
                    planTier: "free",
                    photoLimit: 30,
                    city: "London",
                    country: "UK",
                    venue: "",
                    tag: "Trip",
                    date: "2026-12-01",
                    end: "",
                    lat: 51,
                    lng: 0,
                    ...details,
                    passes: 0,
                    mode: "person",
                    closed: false,
                    editable: true,
                    pinVersion,
                    links: who === userId ? links : [],
                    members: [
                      {
                        id: who,
                        name: "Tester",
                        role:
                          who === userId
                            ? "host"
                            : watching
                              ? "viewer"
                              : "contributor",
                        left: 12,
                      },
                    ],
                    photos: safetyTest
                      ? blocked
                        ? []
                        : [
                            ...(!review
                              ? [{ id: writes[0], owner: otherId }]
                              : []),
                            { id: writes.at(-1), owner: otherId },
                          ]
                      : count
                        ? [
                            {
                              id: [...writes][0],
                              owner: claimed ? otherId : guestId,
                            },
                          ]
                        : [],
                    total: count,
                    book: {},
                  },
                  ...(frozen && who === userId
                    ? [
                        {
                          id: snapId,
                          snapshotAt: "2026-12-24T03:00:00Z",
                          title: "Cloud trip",
                          planTier: "free",
                          photoLimit: 30,
                          date: "2026-12-01",
                          end: "",
                          lat: 51,
                          lng: 0,
                          city: "London",
                          country: "UK",
                          venue: "",
                          tag: "General",
                          closed: true,
                          editable: true,
                          passes: 0,
                          links: [],
                          members: [
                            { id: who, name: "You", role: "viewer", left: 0 },
                          ],
                          photos: [
                            { id: writes[0], owner: "" },
                            { id: writes.at(-1), owner: "" },
                          ],
                          total: 2,
                          book: {},
                        },
                      ]
                    : []),
                ]
              : [],
        });
      }
      if (path === "/rest/v1/projects") {
        assert.equal(data.user_id, who);
        assert.equal(h.authorization, "Bearer " + who);
        project = {
          id: data.id,
          events: data.event_ids,
          kind: data.kind === "post" ? "Post" : "Scrapbook",
          title: data.title,
          caption: data.caption,
          ...data.pages_json,
        };
        return json({});
      }
      if (path === "/rest/v1/reports") {
        assert.equal(h.authorization, "Bearer " + userId);
        assert.deepEqual(data, {
          photo_id: writes[0],
          reason: "privacy",
          note: "Please check",
        });
        review = {
          id: crypto.randomUUID(),
          eventId,
          photoId: writes[0],
          uploaderId: otherId,
          reason: data.reason,
          note: data.note,
          createdAt: new Date().toISOString(),
          status: "open",
          suspended: false,
        };
        return json({}, 201);
      }
      if (path === "/rest/v1/blocked_users") {
        assert.equal(h.authorization, "Bearer " + userId);
        assert.deepEqual(data, { blocked_id: otherId });
        blocked = true;
        return json({}, 201);
      }
      assert.equal(path, "/functions/v1/photo-access");
      if (data.action === "moderate") {
        assert.equal(h.authorization, "Bearer " + userId);
        if (!allowAdmin) return json({ error: "forbidden" }, 403);
        if (data.operation === "list")
          return json({
            items:
              (data.filter === "open") === (review.status === "open")
                ? [review]
                : [],
            more: false,
          });
        assert.equal(data.reportId, review.id);
        if (data.operation === "view")
          return json({ url: "https://storage.test/review", expiresIn: 60 });
        if (data.operation === "suspend") review.suspended = true;
        else if (data.operation === "unsuspend") review.suspended = false;
        else if (data.operation === "remove") review.status = "removed";
        else assert.fail("Unexpected review action");
        return json({ ok: true });
      }
      if (data.action === "join-event-by-code") {
        assert.equal(h.authorization, "Bearer " + who);
        if (who === viewerId) {
          assert.equal(data.code, viewerCode);
          assert(!data.role);
          watching = true;
          return json({ eventId });
        }
        assert.equal(data.code, eventCode);
        if (rosterFull) return json({ error: "seats_full" }, 409);
        joined++;
        return json({ eventId });
      }
      if (data.action === "member") {
        if (data.command.type === "dark") {
          dark = !dark;
          return json({});
        }
        if (data.command.type === "snapshot") {
          frozen = true;
          return json({ eventId: snapId });
        }
        if (
          data.command.type === "pauseInvite" ||
          data.command.type === "resumeInvite"
        ) {
          paused = data.command.type === "pauseInvite";
          return json({});
        }
        if (data.command.type === "rotateViewerCode") {
          assert.equal(who, userId);
          viewerCode = "00221133";
          return json({});
        }
        if (data.command.type === "rotateCode") {
          eventCode = "98765432";
          return json({});
        }
        assert.equal(h.authorization, "Bearer " + who);
        assert(!h["x-guest-token"]);
        if (data.command.type === "register") {
          registered = true;
          guestRegistered = true;
          return json({});
        }
        if (data.command.type === "create") {
          assert.equal(data.command.details.tag, "General");
          assert.equal(data.command.details.mode, "person");
          if (onboarding) {
            assert(registered && verified);
            assert.equal(data.command.value, "free");
            assert.equal(data.command.details.lat, null);
            assert.equal(data.command.details.lng, null);
            assert.equal(data.command.details.title, "First adventure");
            assert(data.command.introId);
            assert(!created);
            details = data.command.details;
          } else assert.equal(data.command.details.lat, 51.5);
          created = true;
          pin = data.command.pin;
          assert.match(pin, /^\d{4}$/);
          assert.equal(data.command.countryCode, onboarding ? "ZZ" : "GB");
          return json({ eventId, pinVersion });
        }
        if (data.command.type === "claim") {
          if (data.claimCode) {
            assert.equal(data.claimCode, "SNAPESTRY-EFGH-6789");
            manual = true;
            return json({ eventId });
          }
          assert.equal(data.guestSessionToken, guestToken);
          assert.equal(data.command.event, eventId);
          claimed = true;
          return json({ eventId });
        }
        if (data.command.type === "join") {
          assert.equal(data.command.id, links[1]);
          return json({ eventId });
        }
      }
      if (data.action === "get") {
        if (delaySign && data.variant === "full")
          await new Promise((resolve) => setTimeout(resolve, 550));
        assert.equal(h.authorization, "Bearer " + who);
        return json({ url: "https://storage.test/get" });
      }
      if (onboarding) {
        assert.equal(h.authorization, "Bearer " + who);
        assert(created && verified);
      } else assert(!h.authorization);
      if (data.action === "preview") {
        if (rosterFull) return json({ error: "full" }, 409);
        assert.equal(data.inviteCode, links[0]);
        assert.equal(data.pin, undefined);
        return json({
          guest: {
            id: eventId,
            title: "Cloud trip",
            hostName: "Ben",
            planTier: "free",
            photoLimit: 30,
            mode: "person",
            passes: 0,
            members: [
              { id: "guest", name: "Guest", role: "contributor", left: 12 },
            ],
            photos: [],
            total: 0,
          },
        });
      }
      if (data.action === "guest") {
        assert.equal(data.pin, undefined);
        assert.equal(data.inviteCode, links[0]);
        guestToken = h["x-guest-token"];
        assert.match(guestToken, /^[0-9a-f]{64}$/);
        return json({ eventId });
      }
      assert.equal(h["x-guest-token"], guestToken);
      assert.equal(data.eventId, eventId);
      if (data.action === "deletePhoto") {
        assert.equal(data.photoId, writes.at(-1));
        count--;
        return json({ deleted: true });
      }
      if (data.action === "guestStatus") {
        const issue = count > 0 && !issued;
        if (issue) issued = true;
        return json({
          guest: {
            claimCode: issue
              ? separate
                ? "SNAPESTRY-EFGH-6789"
                : "SNAPESTRY-ABCD-2345"
              : undefined,
            ownPhotos: count
              ? [{ id: writes.at(-1), createdAt: new Date().toISOString() }]
              : [],
            id: eventId,
            title: "Cloud trip",
            hostName: "Ben",
            planTier: "free",
            photoLimit: 30,
            mode: "person",
            members: [
              { id: guestId, name: "Guest", role: "contributor", left: 12 },
            ],
            photos: [],
            total: count,
            uploaded: count,
          },
        });
      }
      if (data.action === "reserve") {
        attempts++;
        writes.push(data.photoId);
        return json({
          state: "pending",
          attempt: guestId,
          full: "https://storage.test/full",
          thumb: "https://storage.test/thumb",
          headers: { "Content-Type": "image/jpeg", "If-None-Match": "*" },
        });
      }
      if (data.action === "complete") {
        assert.equal(uploads.size, 2);
        count++;
        return json({ state: "complete" });
      }
      throw Error("Unexpected action " + data.action);
    } catch (e) {
      errors.push(String(e));
      return json({}, 500);
    }
  });
  async function login() {
    await page.getByLabel("Email address").fill(email);
    await page.getByText("Send code", { exact: true }).click();
    await page.getByLabel("Email code").fill("012345");
    await page.getByText("Verify code", { exact: true }).click();
  }
  return { page, login };
}

try {
  mkdirSync(".local", { recursive: true });
  const intro = await profile(userId, "ben@example.test", true);
  const first = intro.page;
  const tap = (name) =>
    first.getByRole("button", { name, exact: true }).click();
  const requests = [];
  first.on("request", (req) => {
    if (!req.url().startsWith(app) && req.url().startsWith("https:"))
      requests.push(req.url());
  });
  await first.goto(app);
  await first.locator("dialog .home .world").waitFor();
  assert.doesNotMatch(
    await first.locator(".welcomeWidget").innerText(),
    /whatsapp/i,
  );
  await tap("See how Snapestry works");
  await tap("New event");
  assert.equal(
    await first.getByLabel("Event name").inputValue(),
    "Weekend trip",
  );
  const areaField = first.getByLabel("Rough area (optional)");
  assert.equal(await areaField.inputValue(), "Paris");
  await areaField.fill("");
  await first.getByLabel("Event name").fill("First adventure");

  const choosePhotos = async (files) => {
    const [picker] = await Promise.all([
      first.waitForEvent("filechooser"),
      tap("Add photos (optional)"),
    ]);
    await picker.setFiles(files);
  };
  const cancelPhotos = async () => {
    await choosePhotos([]);
    // Playwright can emit an empty change instead of the native bubbling cancel.
    await first
      .locator(".spotTarget input[type=file]")
      .dispatchEvent("cancel", { bubbles: true });
    await first.getByText("2 of 7").waitFor();
    await first.getByLabel("Event name").waitFor();
  };
  await cancelPhotos();
  await choosePhotos("public/photos/9.jpg");
  await first.locator(".introGrid img").waitFor();
  await cancelPhotos();
  assert.equal(await first.locator(".introGrid img").count(), 1);
  await tap("Next");
  await tap("Open First adventure");
  await tap("Preview with my photos");
  await tap("My scrapbook");
  await first.getByText("Example invite code").waitFor();
  await first.screenshot({ path: ".local/intro4.png" });
  await tap("Next");
  await tap("Sign in and save my draft");
  assert.deepEqual(requests, []);
  await intro.login();
  assert.equal(await first.getByLabel("Group name").inputValue(), "ben");
  assert(!created && !writes.length);
  await first.getByRole("checkbox").check();
  await tap("Save name");
  await first.getByAltText("Scan invitation QR code").waitFor();
  await first.locator("dialog").getByText("0123 4567").waitFor();
  await tap("View-only link");
  await first.getByText(/eight-digit viewer code is unavailable/).waitFor();
  assert.equal(await first.locator("dialog .inviteCode strong").count(), 0);
  assert.equal(await first.locator("dialog").getByText("0123 4567").count(), 0);
  await tap("Close");
  await first.getByText(/1 \/ 30 photos/).waitFor();
  assert.equal(writes.length, 1);
  await tap("Your events");
  await first.getByRole("button", { name: "Add to map" }).waitFor();
  assert.equal(await first.locator(".marker").count(), 0);
  await first.context().close();
  assert.deepEqual(errors, []);
  created = false;
  guestRegistered = false;
  count = 0;
  attempts = 0;
  uploads.clear();
  writes.length = 0;
  const { page: p, login } = await profile(userId, "tester@example.test");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  mkdirSync(".local", { recursive: true });
  await p.goto(app);
  await p
    .getByRole("button", { name: "Sign in with email", exact: true })
    .waitFor();
  await p.getByText(/Hi, I.m Ben/).waitFor();
  await p
    .locator(".sampleLeaf img")
    .first()
    .evaluate((img) => img.decode());
  await p.screenshot({ path: ".local/welcome.png" });
  await click("Have a code?");
  await p.getByLabel("Event code", { exact: true }).fill("0123 4567");
  await click("Sign in to join");
  await p.getByLabel("Email address").waitFor();
  await click("Back");
  await click("Back");
  await click("Turn scrapbook page");
  await p.getByText("Page 2 of 3").waitFor();
  await click("See how Snapestry works");
  await p.getByText("1 of 7").waitFor();
  await p.screenshot({ path: ".local/intro1.png" });
  await p.keyboard.press("Shift+Tab");
  assert.equal(
    await p.evaluate(() => document.activeElement.textContent),
    "Skip tutorial",
  );
  await p.keyboard.press("Escape");
  await p.getByLabel("Email address").waitFor();
  await click("Repeat tutorial");
  await p.locator("#welcomeTitle").waitFor();
  assert.equal(await p.locator("#stepNumber").count(), 0);
  await click("Skip tutorial");
  await p.getByLabel("Email address").waitFor();
  await p.reload();
  await p.getByLabel("Email address").waitFor();
  await click("Repeat tutorial");
  await p.locator("#welcomeTitle").waitFor();
  for (const [i, name] of [
    "See how Snapestry works",
    "New event",
    "Next",
    "Open Weekend trip",
    "Preview with sample photos",
    "My scrapbook",
    "Next",
  ].entries()) {
    await click(name);
    await p.getByText(i + 1 + " of 7", { exact: true }).waitFor();
    assert.match(await p.locator("#stepNumber").innerText(), /Example/);
    if (i === 1) {
      assert.equal(
        await p.getByLabel("Event name").inputValue(),
        "Weekend trip",
      );
      assert.equal(
        await p.getByLabel("Rough area (optional)").inputValue(),
        "Paris",
      );
      assert(await p.getByLabel("Start date").inputValue());
    }
    if (i === 2) {
      await p.locator(".card").getByText("Paris, France").waitFor();
      assert.equal(
        await p.locator(".marker strong").textContent(),
        "Weekend trip",
      );
    }
    if (i === 3) {
      assert.equal(await p.locator(".introGrid img").count(), 6);
      await p
        .locator(".tourEvent")
        .getByText(/6 photos/)
        .waitFor();
      await p
        .locator(".introGrid img")
        .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())));
      await p.goBack();
      await p.getByText("3 of 7").waitFor();
      await click("Open Weekend trip");
    }
    if (i === 5) {
      await p.getByText("Example invite code").waitFor();
      assert.equal(
        await p.locator(".spotTarget canvas,.spotTarget a").count(),
        0,
      );
    }
  }
  assert.equal(
    await p.getByText(/Keep exploring|save as a real event/i).count(),
    0,
  );
  await p
    .getByRole("button", { name: "Sign in with email", exact: true })
    .waitFor();
  assert(!created && !writes.length && !eventOtps);
  await click("Repeat tutorial");
  await p.locator("#welcomeTitle").waitFor();
  await click("See how Snapestry works");
  await click("New event");
  await click("Skip tutorial");
  await p.getByLabel("Email address").waitFor();
  await p.goBack();
  await p.getByText("2 of 7").waitFor();
  await p.goBack();
  await p.getByText("1 of 7").waitFor();
  await p.goBack();
  await p.locator("#welcomeTitle").waitFor();
  assert(!created && !writes.length && !eventOtps);
  await click("Sign in with email");
  await p.getByText(/6-digit code/).waitFor();
  assert.equal((await p.locator(".logo").innerText()).trim(), "Snapestry");
  assert.equal(await p.locator("h1").innerText(), "Sign in to Snapestry");
  await login();
  await click("Explore map");
  await p.getByText("Join with event code", { exact: true }).waitFor();
  await p.screenshot({ path: ".local/ux-home.png" });
  for (const [mode, width] of [
    ["Light", 1280],
    ["Dark", 320],
    ["Scrapbook", 320],
    ["Scrapbook", 390],
  ]) {
    await p.setViewportSize({ width, height: 844 });
    await click("Settings");
    await p.getByRole("radio", { name: mode, exact: true }).check();
    await p.waitForSelector(".appearance:enabled");
    await click("Close");
    assert.equal(
      await p.locator("html").getAttribute("data-theme"),
      mode.toLowerCase(),
    );
    for (const view of ["List", "Map"]) {
      await click(view);
      const actions = p.locator(".homeActions");
      assert(
        await actions.evaluate((el) => {
          const [join, saved] = Array.from(el.children, (b) =>
            b.getBoundingClientRect(),
          );
          return (
            join.left >= 0 &&
            saved.right <= innerWidth &&
            saved.left - join.right >= 8 &&
            saved.y === join.y &&
            [...el.children].every((b) => b.scrollWidth <= b.clientWidth)
          );
        }),
        mode + " " + view + " should keep both actions separate and visible",
      );
      assert(
        await p
          .locator(".dateButton span")
          .evaluate((el) => el.clientWidth >= el.scrollWidth),
      );
    }
  }
  const world = p.locator(".world");
  const area = await world.boundingBox();
  await p.mouse.move(area.x + 88, area.y + 144);
  await p.mouse.down();
  await p.mouse.move(area.x + 143, area.y + 144);
  await p.waitForTimeout(740);
  await p.mouse.up();
  assert.equal(await p.locator("dialog").count(), 0);
  await p.mouse.down();
  await p.waitForTimeout(750);
  await p.mouse.up();
  const mapPin = (selector) =>
    p
      .locator(selector + " > .mapPin")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundImage);
  const miniPin = await mapPin(".miniMap");
  assert.notEqual(miniPin, "none");
  await click("Start event");
  assert.equal(await mapPin(".miniMap"), miniPin);
  await click("Close");
  await click("New event");
  await p.getByLabel("Event name").fill("Cloud trip");
  await p.getByText("Add a rough area for your map (optional)").click();
  await click("Choose on map");
  const chooser = p.locator(".picker .world");
  await chooser.scrollIntoViewIfNeeded();
  assert.equal(await mapPin(".picker .world"), miniPin);
  const pickerArea = await chooser.boundingBox();
  const transform = () =>
    chooser.locator(".atlas g[transform]").first().getAttribute("transform");
  const initialTransform = await transform();
  await p.mouse.move(pickerArea.x + 80, pickerArea.y + 105);
  await p.mouse.down();
  await p.mouse.move(pickerArea.x + 121, pickerArea.y + 108, { steps: 5 });
  await p.mouse.up();
  assert.notEqual(await transform(), initialTransform);
  await click("Use this area");
  await p.locator("dialog .miniMap").waitFor();
  assert.equal(await p.getByLabel("City", { exact: true }).count(), 0);
  assert.equal(await p.getByLabel("Latitude").count(), 0);
  assert.equal(await p.locator("select[name=mode]").isVisible(), false);
  await p.getByText("Advanced settings", { exact: true }).click();
  await p.getByText(/Helps organize/).waitFor();
  await p.getByText(/sharing evenly gives/).waitFor();
  await p.evaluate(() =>
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (_, fail) => fail({ code: 1 }) },
    }),
  );
  await click("Adjust map marker");
  await click("Center map near me");
  await p.getByText(/Location permission denied/).waitFor();
  await p.evaluate(() =>
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (ok) =>
          ok({ coords: { latitude: 48.8566, longitude: 2.3522 } }),
      },
    }),
  );
  await click("Center map near me");
  await p.getByText(/Move the map to choose/).waitFor();
  await click("Use this area");
  await p.locator(".miniMap").waitFor();
  await p.getByLabel("Postcode", { exact: true }).fill("SW1A 1AA");
  await click("Find area");
  await p.locator(".addressOption").first().click();
  assert(!/51\.5|-0\.13/.test(await p.locator("dialog").innerText()));
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Create event" })
    .click();
  await p.getByText("0123 4567").waitFor();
  assert.equal(await mapPin(".eventInfo .miniMap"), miniPin);
  await p.screenshot({ path: ".local/ux-event.png" });
  await p
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin: app });
  await click("Copy code");
  await p.getByText("Copied!", { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "0123 4567",
  );
  await click("Invite");
  const uploadPanel = p.getByRole("group", { name: "Upload event code" });
  await uploadPanel.getByText("0123 4567").waitFor();
  const link = await p.locator("dialog input").inputValue();
  assert.equal(link, app + "/e/" + links[0]);
  const qr = p.getByAltText("Scan invitation QR code");
  await qr.evaluate((img) => img.decode());
  assert.equal(await p.getByText("Passcode").count(), 0);
  await click("Pause invite link");
  await click("Resume invite link");
  p.once("dialog", (d) => d.accept());
  await click("Regenerate event code");
  await p.locator("dialog").getByText("9876 5432").waitFor();
  await click("View-only link");
  const viewerPanel = p.getByRole("group", { name: "View-only event code" });
  await viewerPanel.getByText("0045 1234").waitFor();
  await viewerPanel.getByRole("button", { name: "Copy code" }).click();
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "0045 1234",
  );
  p.once("dialog", (d) => d.accept());
  await click("Regenerate event code");
  await viewerPanel.getByText("0022 1133").waitFor();
  assert.equal(eventCode, "98765432");
  await p.screenshot({ path: ".local/viewer-invite.png" });
  const viewerLink = await p.locator("dialog input").inputValue();
  assert.equal(viewerLink, app + "/e/" + links[1] + "?viewer=1");
  await click("Close");
  await click("Your events");
  await click("Join with event code");
  await p.getByLabel("Event code", { exact: true }).fill("9876-5432");
  rosterFull = true;
  const rejection = p.waitForEvent("dialog").then(async (d) => {
    await d.accept();
    return d.message();
  });
  await click("Join event");
  assert.match(await rejection, /no contributor spaces left/);
  assert.equal(joined, 0);
  rosterFull = false;
  await click("Join event");
  await p.locator(".eventCode").waitFor();
  assert.equal(joined, 1);
  const watch = await profile(viewerId, "viewer@example.test");
  const v = watch.page;
  await v.goto(app);
  await v.getByRole("button", { name: "Have a code?" }).click();
  await v.getByLabel("Event code", { exact: true }).fill("0022 1133");
  await v.getByRole("button", { name: "Sign in to join" }).click();
  await watch.login();
  await v.getByText(/Viewing/).waitFor();
  assert.equal(await v.locator("input[type=file],.eventCode").count(), 0);
  assert.equal(
    await v.getByRole("button", { name: "Invite", exact: true }).count(),
    0,
  );
  await v.context().close();
  const other = await profile(otherId, "guest@example.test");
  const g = other.page;
  rosterFull = true;
  await g.goto(link);
  await g
    .getByRole("status")
    .filter({ hasText: /no contributor spaces left/ })
    .waitFor();
  assert.equal(await g.locator("input[type=file]").count(), 0);
  rosterFull = false;
  await g.reload();
  await g.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  await g.getByText("Add photos", { exact: true }).waitFor();
  await g.getByText('Ben invited you to "Cloud trip"').waitFor();
  await g.screenshot({ path: ".local/ux-guest.png" });
  assert.equal(await g.getByLabel("Passcode").count(), 0);
  await g.locator("input[type=file]").setInputFiles("public/photos/8.jpg");
  await g.getByText("Add photo", { exact: true }).click();
  await g.getByText("Retry", { exact: true }).waitFor();
  await g.reload();
  await g.getByText("Retry", { exact: true }).click();
  await g.getByText("1 photo added by you").waitFor();
  assert.equal(new Set(writes).size, 1);
  assert.equal(count, 1);
  await g.getByText("SNAPESTRY-ABCD-2345").waitFor();
  await g.getByRole("button", { name: "Sign in", exact: true }).click();
  await other.login();
  await g.getByLabel("Group name").fill("Guest");
  await g.getByRole("checkbox").check();
  await g.getByRole("button", { name: "Save name" }).click();

  await g.getByText(/1 \/ 30 photos/).waitFor();
  assert(guestRegistered && claimed);
  assert.equal(eventOtps, 1);
  await g.goto(viewerLink);
  await g.getByLabel("Passcode", { exact: true }).fill(pin);
  await g.getByRole("button", { name: "Join", exact: true }).click();
  await g.getByText(/1 \/ 30 photos/).waitFor();

  const { page: second } = await profile("second-guest", "unused@example.test");
  count = 0;
  await second.goto(link);
  await second.locator("input[type=file]").setInputFiles("public/photos/8.jpg");
  assert.equal(await second.getByText("Copy code").count(), 0);
  await second.getByText("Add photo", { exact: true }).click();
  const crossDevice = await second.locator(".claimCode").innerText();
  assert.equal(crossDevice, "SNAPESTRY-EFGH-6789");
  second.once("dialog", (dialog) => dialog.accept());
  await second.getByRole("button", { name: "Delete photo 1" }).click();
  await second
    .getByRole("button", { name: "Delete photo 1" })
    .waitFor({ state: "hidden" });
  assert.equal(count, 0);
  await second.locator("input[type=file]").setInputFiles("public/photos/8.jpg");
  await second.getByText("Add photo", { exact: true }).click();
  await second.getByText(crossDevice).waitFor();
  await second.close();
  await p.bringToFront();
  await p.reload();
  await p.locator(".card").first().click();
  await p
    .locator(".grid img[src]")
    .first()
    .evaluate((img) => img.decode());
  await click("Save frozen copy");
  await p.getByText(/Frozen copy.*Saved/).waitFor();
  assert.equal(await p.locator(".grid img").count(), 2);
  count = 0;
  await click("Your events");
  await click("Frozen copy 1");
  await p.locator(".card").first().click();
  await p.getByText(/Frozen copy.*Saved/).waitFor();
  assert.equal(await p.locator(".grid img").count(), 2);
  delaySign = true;
  await click("Download all photos");
  await p.getByText(/Downloading 0 of 2/).waitFor();
  await click("Cancel");
  await p.getByText("Download cancelled.").waitFor();
  delaySign = false;
  const zip = p.waitForEvent("download");
  await click("Download all photos");
  const file = await zip;
  assert.match(file.suggestedFilename(), /\.zip$/);
  await file.saveAs(".local/ux-download.zip");
  const contents = readFileSync(await file.path());
  assert.equal(contents.readUInt32LE(0), 0x04034b50);
  assert.equal(contents.readUInt16LE(contents.length - 12), 2);
  await p.getByText(/ZIP sent/).waitFor();
  count = 1;
  await click("My scrapbook");
  await click("Page editor");
  await p.getByLabel("Project name").fill("Before recovery");
  await p.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.equal(project.title, "Before recovery");
  await p.getByLabel("Project name").fill("Recovered work");
  await p.reload();
  await p.locator("header .libraryButton").click();
  await p.getByRole("button", { name: "Open Recovered work" }).waitFor();
  await click("Settings");
  await p.getByText(/Plus unlocked/).waitFor();
  const mapSize = p.getByRole("slider", { name: "Map photo size" });
  await mapSize.press("ArrowRight");
  assert.equal(await mapSize.inputValue(), "105");
  await p.reload();
  await click("Settings");
  assert.equal(await mapSize.inputValue(), "105");
  await p.getByLabel("Move uploads to your account").fill(crossDevice);
  await click("Claim photos");
  await p.locator("dialog").waitFor({ state: "detached" });
  assert(manual);
  await click("Post");
  await click("Page editor");
  await p.getByLabel("Project name").fill("Beta post");
  await p.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.equal(project.title, "Beta post");
  assert.equal(project.kind, "Post");
  ({ output } = await buildApp("false"));
  frozen = false;
  project = undefined;
  const free = await profile(userId, "free@example.test");
  const page = free.page;
  await page.goto(app);
  await page
    .getByRole("button", { name: "Sign in with email", exact: true })
    .click();
  await free.login();
  await page.locator(".card").first().click();
  await page.locator(".grid img").first().waitFor();
  for (const name of ["Save frozen copy", "Download all photos"])
    assert.equal(
      await page.getByRole("button", { name, exact: true }).count(),
      0,
    );
  for (const name of ["My scrapbook", "Page editor"])
    await page.getByRole("button", { name, exact: true }).click();
  await page.getByLabel("Project name").fill("Free book");
  await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.equal(project.title, "Free book");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByText(/Includes photos from a Free event/).waitFor();
  safetyTest = true;
  await page.reload();
  await page.locator(".card").first().click();
  await page.locator(".grid button").first().click();
  const press = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await press("Report photo");
  await page.getByLabel("Reason").selectOption("privacy");
  await page.getByLabel("Note (optional)").fill("Please check");
  await press("Send report");
  await page.locator("dialog.wide").waitFor({ state: "detached" });
  assert.equal(await page.locator(".grid button").count(), 1);
  page.on("dialog", (dialog) => dialog.accept());
  await page.locator(".grid button").click();
  await press("Block user");
  await page.getByText("No photos yet.").waitFor();
  await page.goto(app + "/admin");
  await page.getByText(/Only authorized moderators/).waitFor();
  assert.equal(await page.locator("article").count(), 0);
  allowAdmin = true;
  await page.reload();
  await page.getByText("Please check").waitFor();
  await press("View photo");
  await page.locator(".moderationPhoto").waitFor();
  await press("Close");
  await press("Suspend user");
  await press("Unsuspend user");
  await page
    .getByRole("button", { name: "Suspend user", exact: true })
    .waitFor();
  await press("Remove photo");
  await page.getByText("No open reports.").waitFor();
  await press("Resolved");
  await page.getByText("Please check").waitFor();
  assert.equal(review.status, "removed");
  assert(!review.suspended);
  assert.deepEqual(errors, []);
  console.log(
    "Mock cloud passed OTP, map selection, codes, QR uploads, claims, private snapshots, ZIP, drafts, reports, blocks and moderation",
  );
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
