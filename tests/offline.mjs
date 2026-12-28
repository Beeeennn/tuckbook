import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { tagged } from "./jpeg-fixture.mjs";
import { cleanJpeg } from "../supabase/functions/_shared/jpeg.ts";
const b = await launch();
try {
  const ctx = await b.newContext(),
    p = await ctx.newPage();
  p.setDefaultTimeout(11000);
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => console.error(e.message));
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const wait = (t) => p.getByText(t).first().waitFor();
  await p.goto(pathToFileURL("Snapestry.html").href);
  await p
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  await ctx.setOffline(true);
  await p.locator("input[type=file]").setInputFiles({
    name: "gps.jpg",
    mimeType: "image/jpeg",
    buffer: tagged,
  });
  await click("Portrait");
  const crop = p.locator(".cropFrame");
  await crop.locator("img").evaluate((img) => img.decode());
  await crop.hover();
  await p.mouse.wheel(0, -260);
  await p.waitForFunction(
    () =>
      parseFloat(document.querySelector(".cropFrame img").style.width) > 100,
  );
  const before = await crop
    .locator("img")
    .evaluate((img) => img.style.objectPosition);
  await p.mouse.down();
  await p.mouse.move(
    (await crop.boundingBox()).x + 10,
    (await crop.boundingBox()).y + 30,
    { steps: 6 },
  );
  await p.mouse.up();
  assert.notEqual(
    await crop.locator("img").evaluate((img) => img.style.objectPosition),
    before,
  );
  assert.equal(await p.locator("dialog input[type=range]").count(), 0);
  await click("Add photo");
  await wait("Waiting to upload");
  const queued = await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("snapestry");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const all = request.result
            .transaction("uploads")
            .objectStore("uploads")
            .getAll();
          all.onsuccess = () => resolve(all.result[0].photo);
          all.onerror = () => reject(all.error);
        };
      }),
  );
  for (const [url, max] of [
    [queued.url, 2048],
    [queued.thumb, 300],
  ]) {
    const bytes = Buffer.from(url.split(",")[1], "base64");
    assert(!bytes.includes("Exif") && !bytes.includes("private-"));
    assert(bytes.equals(cleanJpeg(bytes, max).bytes));
  }
  await p.reload();
  await p
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  await wait("Waiting to upload");
  await ctx.setOffline(false);
  await wait(/5 \/ 24 photos/);
  await p.getByLabel("Manage event").click();
  await click("Close uploads");
  await wait(/5 \/ 24 photos · Closed/);
  await click("My scrapbook");
  await click("Export pages");
  await p.locator("dialog select").selectOption("1");
  const saved = p.waitForEvent("download");
  await click("Save images");
  const file = await saved;
  const fs = await import("node:fs");
  const dimensions = await p.evaluate(
    async (data) => {
      const img = new Image();
      img.src = "data:image/jpeg;base64," + data;
      await img.decode();
      return [img.width, img.height];
    },
    fs.readFileSync(await file.path(), "base64"),
  );
  assert.deepEqual(dimensions, [1080, 1920]);
  console.log(
    "Offline queue survived reload, synced once and produced 1080 x 1920 export",
  );
} finally {
  await b.close();
}
