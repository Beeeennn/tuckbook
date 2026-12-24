import { launch } from "./launch.mjs";
import assert from "node:assert/strict";
import { build } from "vite";
import { readFileSync } from "node:fs";
const app = "https://tuckbook.test",
  root = "https://cloud.test";
const { output } = await build({
  logLevel: "error",
  build: { write: false },
  define: {
    "import.meta.env.VITE_PRE_BETA": JSON.stringify("TrUe"),
    "import.meta.env.VITE_USE_CLOUD": JSON.stringify("true"),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      "sb_publishable_test",
    ),
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(root),
  },
});
const browser = await launch();
const userId = crypto.randomUUID(),
  otherId = crypto.randomUUID(),
  eventId = crypto.randomUUID(),
  guestId = crypto.randomUUID(),
  links = [crypto.randomUUID(), crypto.randomUUID()],
  pinVersion = crypto.randomUUID();
const errors = [],
  writes = [],
  uploads = new Set();
let guestToken,
  pin,
  created = false,
  manual = false,
  claimed = false,
  count = 0,
  project,
  guestRegistered = false,
  attempts = 0;
const jpeg = readFileSync("public/photos/0.jpg");
async function profile(who, email) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  let registered = who === userId,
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
        const file = output.find(
          (f) =>
            f.fileName ===
            (path.startsWith("/assets/") ? path.slice(1) : "index.html"),
        );
        return route.fulfill({
          body: file.code || file.source,
          contentType: path.endsWith(".js")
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
          if (path === "/thumb" && attempts === 1) return json({}, 503);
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
      assert.equal(url.origin, root);
      assert.equal(h.apikey, "sb_publishable_test");
      const data = req.postDataJSON();
      if (path === "/auth/v1/otp") {
        assert.equal(data.email, email);
        return json({});
      }
      if (path === "/auth/v1/verify") {
        assert.equal(data.type, "email");
        assert.equal(data.token, "012345");
        return json({
          user: { id: who, email },
          access_token: who,
          refresh_token: "refresh",
          expires_in: 3600,
        });
      }
      if (path === "/rest/v1/rpc/tuckbook_view") {
        assert.equal(h.authorization, "Bearer " + who);
        if (!registered) return json(null);
        return json({
          now: Date.now(),
          user: {
            id: who,
            name: "Tester",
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
            created && (who === userId || claimed)
              ? [
                  {
                    id: eventId,
                    title: "Cloud trip",
                    city: "London",
                    country: "UK",
                    venue: "",
                    tag: "Trip",
                    date: "2026-12-01",
                    end: "",
                    lat: 51,
                    lng: 0,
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
                        role: who === userId ? "host" : "contributor",
                        left: 12,
                      },
                    ],
                    photos: count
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
      assert.equal(path, "/functions/v1/photo-access");
      if (data.action === "member") {
        assert.equal(h.authorization, "Bearer " + who);
        assert(!h["x-guest-token"]);
        if (data.command.type === "register") {
          registered = true;
          guestRegistered = true;
          return json({});
        }
        if (data.command.type === "create") {
          created = true;
          pin = data.command.pin;
          assert.match(pin, /^\d{4}$/);
          assert.equal(data.command.countryCode, "GB");
          return json({ eventId, pinVersion });
        }
        if (data.command.type === "claim") {
          if (data.claimCode) {
            assert.equal(data.claimCode, "TB-EFGH-6789");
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
        assert.equal(h.authorization, "Bearer " + who);
        return json({ url: "https://storage.test/get" });
      }
      assert(!h.authorization);
      if (data.action === "guest") {
        assert.equal(data.pin, pin);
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
                ? "TB-EFGH-6789"
                : "TB-ABCD-2345"
              : undefined,
            ownPhotos: count
              ? [{ id: writes.at(-1), createdAt: new Date().toISOString() }]
              : [],
            id: eventId,
            title: "Cloud trip",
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
  const { page: p, login } = await profile(userId, "tester@example.test");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto(app);
  await login();
  await click("New event");
  await p.getByLabel("Event title").fill("Cloud trip");
  await p.getByPlaceholder("Search cities or enter your own").fill("London");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Create event" })
    .click();
  await click("Invite");
  const link = await p.locator("dialog input").inputValue();
  assert.equal(link, app + "/e/" + links[0]);
  const qr = p.getByAltText("Scan invitation QR code");
  await qr.evaluate((img) => img.decode());
  await click("Viewer");
  const viewerLink = await p.locator("dialog input").inputValue();
  assert.equal(viewerLink, app + "/e/" + links[1] + "?viewer=1");
  await click("Close");

  const other = await profile(otherId, "guest@example.test");
  const g = other.page;
  await g.goto(link);
  await g.getByLabel("Display name").fill("Guest");
  await g.getByLabel("Event PIN").fill(pin);
  await g.getByText("Continue as guest").click();
  await g.locator("input[type=file]").setInputFiles("public/photos/8.jpg");
  await g.getByText("Add photo", { exact: true }).click();
  await g.getByText("Retry", { exact: true }).waitFor();
  await g.reload();
  await g.getByText("Retry", { exact: true }).click();
  await g.getByText("1 photo added by you").waitFor();
  assert.equal(new Set(writes).size, 1);
  assert.equal(count, 1);
  await g.getByText("TB-ABCD-2345").waitFor();
  await g.getByText("Sign in & claim photos").click();
  await other.login();
  await g.getByLabel("Display name").fill("Guest");
  await g.getByRole("checkbox").check();
  await g.getByRole("button", { name: "Create profile" }).click();

  await g.getByText(/1 \/ 24 photos/).waitFor();
  assert(guestRegistered && claimed);
  await g.goto(viewerLink);
  await g.getByLabel("PIN", { exact: true }).fill(pin);
  await g.getByRole("button", { name: "Join", exact: true }).click();
  await g.getByText(/1 \/ 24 photos/).waitFor();

  const { page: second } = await profile("second-guest", "unused@example.test");
  count = 0;
  await second.goto(link);
  await second.getByLabel("Display name").fill("Other guest");
  await second.getByLabel("Event PIN").fill(pin);
  await second.getByText("Continue as guest").click();
  await second.locator("input[type=file]").setInputFiles("public/photos/8.jpg");
  assert.equal(await second.getByText("Copy code").count(), 0);
  await second.getByText("Add photo", { exact: true }).click();
  const crossDevice = await second.locator(".claimCode").innerText();
  assert.equal(crossDevice, "TB-EFGH-6789");
  second.once("dialog", (dialog) => dialog.accept());
  await second.getByRole("button", { name: "Delete photo 1" }).click();
  await second.getByText("0 photos added by you").waitFor();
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
  await p.getByLabel("Have a guest claim code?").fill(crossDevice);
  await click("Claim photos");
  await p.locator("dialog").waitFor({ state: "detached" });
  assert(manual);
  await click("Post");
  await click("Page editor");
  await p.getByLabel("Project name").fill("Beta post");
  await p.getByRole("button", { name: "Saved", exact: true }).waitFor();
  assert.equal(project.title, "Beta post");
  assert.equal(project.kind, "Post");
  assert.deepEqual(errors, []);
  console.log(
    "Cloud build passed with mock services: email OTP, QR links, guest retry, claim, media and private draft recovery",
  );
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
