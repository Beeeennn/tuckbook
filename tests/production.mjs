import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { checkPublicPages } from "./production-public.mjs";
import { build } from "vite";
import { productionConfig } from "../scripts/production-config.mjs";
import { launch } from "./launch.mjs";
import { checkAdmin } from "./production-admin.mjs";

const out = resolve("dist-production");
for (const config of ["wrangler.jsonc", "wrangler.production.jsonc"]) {
  const worker = JSON.parse(await readFile(config, "utf8"));
  assert.equal(worker.name, "snapestry");
  assert.deepEqual(worker.assets, {
    directory: "./dist-production",
    html_handling: "none",
    not_found_handling: "none",
  });
}
assert.deepEqual((await readdir(out)).sort(), [
  "_redirects",
  "admin.html",
  "assets",
  "delete-account.html",
  "guest.html",
  "index.html",
  "privacy.html",
  "support.html",
]);
assert.equal(
  (await readFile(resolve(out, "_redirects"), "utf8"))
    .trim()
    .replaceAll("\r\n", "\n"),
  [
    "/ /index.html 200",
    "/e/:token /guest.html 200",
    "/e/:token/ /guest.html 200",
    "/admin /admin.html 200",
    "/admin/ /admin.html 200",
    ...["privacy", "support", "delete-account"].flatMap((route) => [
      `/${route} /${route}.html 200`,
      `/${route}/ /${route}.html 200`,
    ]),
  ].join("\n"),
);
const html = await readFile(resolve(out, "index.html"), "utf8");
const guest = await readFile(resolve(out, "guest.html"), "utf8");
const admin = await readFile(resolve(out, "admin.html"), "utf8");
assert.match(admin, /name="robots" content="noindex, nofollow, noarchive"/);
assert.match(admin, /name="referrer" content="no-referrer"/);
assert.doesNotMatch(guest, /assets\/admin-/);
assert.doesNotMatch(admin, /assets\/guest-/);
assert.match(guest, /name="robots" content="noindex, nofollow"/);
assert.match(guest, /name="referrer" content="no-referrer"/);
assert.doesNotMatch(
  html,
  /<script|\/photos\/|\/src\/main|supabase|data:image\/jpeg/i,
);
for (const file of await readdir(resolve(out, "assets"))) {
  assert.match(
    file,
    /^((admin|guest|icon)-[\w-]+\.(js|css)|site-[\w-]+\.css|(paper|3|18)-[\w-]+\.jpg)$/,
  );
  if (file.endsWith(".jpg")) {
    // Only the app's two welcome prints and paper texture belong in the site.
    const name = file.split("-")[0];
    const source =
      name === "paper" ? "src/data/paper.jpg" : `public/photos/${name}.jpg`;
    assert.ok(
      (await readFile(resolve(out, "assets", file))).equals(
        await readFile(source),
      ),
    );
  }
}
assert.throws(
  () => productionConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: "private-key" }),
  /publishable/,
);

// Use synthetic settings for browser tests. Never contact the configured project.
const origin = "https://snapestry.test",
  api = "https://storage-api.test";
const config = productionConfig({
  VITE_SUPABASE_URL: api,
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
});
const { output } = await build({
  ...config,
  logLevel: "error",
  build: { ...config.build, write: false },
});
for (const chunk of output.filter((f) => f.type === "chunk")) {
  for (const id of Object.keys(chunk.modules)) {
    assert.doesNotMatch(
      id.replaceAll("\\", "/"),
      /\/src\/(main|local|demo|World|CanvasEditor|Library|EventScreen|Onboarding|data\/places)\./,
    );
    if (id.endsWith("Moderation.tsx")) assert.equal(chunk.name, "admin");
  }
}
const invite = crypto.randomUUID(),
  eventId = crypto.randomUUID(),
  attempt = crypto.randomUUID();
const link = origin + "/e/" + invite;
const browser = await launch();
try {
  await checkPublicPages(browser, origin);
  await checkAdmin({ browser, output, origin, api });
  const page = await browser.newPage({ viewport: { width: 320, height: 680 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let proof,
    fault,
    issued = false,
    failUpload = true,
    left = 2,
    admitted = false;
  const photos = [],
    actions = [],
    reserved = [],
    puts = new Set();
  const claimCode = "SNAPESTRY-ABCD-2345";
  const summary = () => ({
    id: eventId,
    title: "A weekend by the sea",
    hostName: "Sam",
    photoLimit: 30,
    mode: "person",
    members: [{ id: "guest", name: "Guest", role: "contributor", left }],
    photos: [],
    total: photos.length,
    uploaded: photos.length,
    ownPhotos: photos,
  });
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      h = req.headers();
    const json = (data, status = 200) =>
      route.fulfill({
        status,
        json: data,
        headers: { "access-control-allow-origin": origin },
      });
    try {
      if (url.origin === origin) {
        const file = url.pathname.startsWith("/e/")
          ? "guest.html"
          : url.pathname.slice(1);
        const asset = output.find((f) => f.fileName === file);
        assert.ok(asset, "Unexpected site resource");
        return route.fulfill({
          contentType: file.endsWith(".html")
            ? "text/html"
            : file.endsWith(".css")
              ? "text/css"
              : "application/javascript",
          body: asset.code ?? asset.source,
        });
      }
      assert.ok(!h.referer && !h.authorization);
      if (url.origin === "https://objects.test") {
        assert.equal(req.method(), "PUT");
        assert.ok(!h.apikey && !h["x-guest-token"]);
        assert.equal(h["if-none-match"], "*");
        assert.equal(h["content-type"], "image/jpeg");
        const bytes = req.postDataBuffer();
        assert.ok(
          bytes.length <= 600 * 1024 && bytes[0] === 255 && bytes[1] === 216,
        );
        assert.ok(!bytes.includes(Buffer.from("Exif\0\0")));
        if (failUpload && url.pathname === "/full") {
          failUpload = false;
          return json({}, 503);
        }
        const existed = puts.has(url.pathname);
        puts.add(url.pathname);
        return json({}, existed ? 412 : 200);
      }
      assert.equal(url.origin, api);
      assert.equal(url.pathname, "/functions/v1/photo-access");
      assert.equal(h.apikey, "sb_publishable_fixture");
      assert.ok(/^[a-f0-9]{64}$/.test(h["x-guest-token"]));
      proof ??= h["x-guest-token"];
      assert.ok(proof === h["x-guest-token"], "Guest session changed");
      const body = req.postDataJSON();
      actions.push(body.action);
      if (fault)
        return json({ error: fault }, fault === "forbidden" ? 403 : 409);
      if (["preview", "guest"].includes(body.action)) {
        assert.equal(body.inviteCode, invite);
        assert.equal(body.pin, undefined);
        if (body.action === "preview") return json({ guest: summary() });
        admitted = true;
        return json({ eventId });
      }
      assert.ok(admitted);
      assert.equal(body.eventId, eventId);
      if (body.action === "guestStatus") {
        const data = summary();
        if (!issued && photos.length) {
          data.claimCode = claimCode;
          issued = true;
        }
        return json({ guest: data });
      }
      if (body.action === "reserve") {
        assert.ok(body.bytes > 0 && body.thumbBytes > 0);
        reserved.push(body.photoId);
        return json({
          state: "pending",
          attempt,
          headers: { "Content-Type": "image/jpeg", "If-None-Match": "*" },
          full: "https://objects.test/full",
          thumb: "https://objects.test/thumb",
        });
      }
      if (body.action === "complete") {
        assert.equal(puts.size, 2);
        assert.equal(body.attempt, attempt);
        assert.equal(body.photoId, reserved.at(-1));
        photos.push({ id: body.photoId, createdAt: new Date().toISOString() });
        left--;
        return json({ state: "complete" });
      }
      if (body.action === "deletePhoto") {
        assert.equal(body.photoId, photos[0].id);
        photos.shift();
        left++;
        return json({ deleted: true });
      }
      throw Error("Unexpected guest action");
    } catch (error) {
      errors.push(error.message);
      return json({}, 500);
    }
  });
  const file = page.locator("input[type=file]");
  await page.goto(link + "?viewer=1");
  await page.getByText("Viewer invitation").waitFor();
  await page.goto(origin + "/e/not-an-invite");
  await page.getByRole("alert").waitFor();
  assert.equal(actions.length, 0);
  for (const [error, notice] of [
    ["paused", "paused"],
    ["closed", "closed"],
    ["full", "contributor spaces"],
    ["forbidden", "no longer active"],
  ]) {
    fault = error;
    await page.goto(link);
    await page.getByText(new RegExp(notice, "i")).waitFor();
    assert.equal(await file.count(), 0);
  }
  fault = null;
  left = 0;
  await page.goto(link);
  await page.getByText("No slots left").waitFor();
  assert.ok(await file.isDisabled());
  left = 2;
  await page.reload();
  await page.getByText("A weekend by the sea").waitFor();
  assert.ok(
    await page.getByText(/invited members can save your photos/).isVisible(),
  );
  assert.ok(actions.every((action) => action === "preview"));
  assert.equal(
    await page.getByText(/Only share photos you have permission/).count(),
    1,
  );
  assert.equal(await page.getByText("Copy code").count(), 0);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  if (process.env.GUEST_SCREENSHOTS)
    await page.screenshot({ path: ".local/guest-start.png", fullPage: true });
  const photo = "public/photos/8.jpg";
  const dialog = page.waitForEvent("dialog").then(async (d) => {
    assert.match(d.message(), /Choose fewer/);
    await d.dismiss();
  });
  await file.setInputFiles([photo, photo, photo]);
  await dialog;
  await file.setInputFiles(photo);
  await page.getByRole("button", { name: "Add photo", exact: true }).click();
  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await retry.waitFor();
  await page.reload();
  await retry.click();
  await page.getByText("1 photo added by you").waitFor();
  assert.equal(photos.length, 1);
  assert.equal(reserved.length, 2);
  assert.equal(new Set(reserved).size, 1);
  assert.equal(actions.filter((a) => a === "guest").length, 1);
  await page.reload();
  await page.getByText(claimCode).waitFor();
  assert.equal(await page.locator("a[href='snapestry:///account']").count(), 1);
  await page
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.getByText("Copy code").click();
  await page.getByText("Copied").waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    claimCode,
  );
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  if (process.env.GUEST_SCREENSHOTS)
    await page.screenshot({ path: ".local/guest-receipt.png", fullPage: true });
  const del = page.getByRole("button", { name: "Delete photo 1" });
  page.once("dialog", (d) => d.dismiss());
  await del.click();
  assert.equal(photos.length, 1);
  page.once("dialog", (d) => d.accept());
  await del.click();
  await del.waitFor({ state: "detached" });
  assert.equal(photos.length, 0);
  assert.equal(await page.getByText(claimCode).count(), 0);
  fault = "forbidden";
  await page.reload();
  await page.getByText(/no longer active/).waitFor();
  assert.equal(await file.count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
console.log(
  "Production isolation, QR preview, limits, retries, claim codes and guest deletion passed",
);
