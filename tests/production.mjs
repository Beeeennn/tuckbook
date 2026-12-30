import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launch } from "./launch.mjs";

// Until guest and staff routes move across, this build needs no scripts or assets.
const out = resolve("dist-production");
assert.deepEqual(await readdir(out), ["index.html"]);
const html = await readFile(resolve(out, "index.html"), "utf8");
assert.match(html, /<h1>Snapestry<\/h1>/);
assert.match(html, /name="robots" content="noindex, nofollow"/);
assert.doesNotMatch(
  html,
  /<script|\/photos\/|\/src\/main|supabase|data:image/i,
);

// Check the actual build without a network connection or a running prototype.
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  const entry = pathToFileURL(resolve(out, "index.html")).href;
  const requests = [];
  await page.route("**/*", (route) => {
    requests.push(route.request().url());
    return route.request().url() === entry ? route.continue() : route.abort();
  });
  await page.goto(entry);
  assert.equal(await page.getByRole("heading").innerText(), "Snapestry");
  assert.equal(await page.locator("script").count(), 0);
  assert.ok(
    requests.every((url) => url === entry),
    "Unexpected resource request",
  );
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
} finally {
  await browser.close();
}
console.log("Production preview isolation passed");
