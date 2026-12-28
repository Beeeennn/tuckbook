import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await launch();
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  p.setDefaultTimeout(6500);
  // Check the text drawn into exported JPEGs, independently of the UI copy.
  await p.addInitScript(() => {
    window.watermarks = [];
    const drawText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (/^(Snapestry|snapestry)$/i.test(text)) window.watermarks.push(text);
      return drawText.call(this, text, ...args);
    };
  });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const open = async (title) => {
    await p.locator(".card").filter({ hasText: title }).first().click();
  };
  const preview = p.getByAltText("Instagram post preview");
  const dimensions = () =>
    preview.evaluate(async (el) => {
      await el.decode();
      return [el.naturalWidth, el.naturalHeight];
    });
  const caption = p.getByLabel("Caption", { exact: true });
  const fits = async () =>
    assert(
      await p
        .locator(".tabs")
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            document.documentElement.scrollWidth <= window.innerWidth,
        ),
    );
  await p.goto(pathToFileURL("Snapestry-Demo.htm").href);
  assert.equal(await p.title(), "Snapestry \u00b7 Your events");
  assert.equal((await p.locator(".logo").innerText()).trim(), "Snapestry");
  await open("Amalfi days");
  for (const width of [320, 375, 390, 430, 500]) {
    await p.setViewportSize({ width, height: 844 });
    await fits();
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await click("Post");
  assert.deepEqual(await dimensions(), [2160, 2700]);
  await fits();
  await p.screenshot({ path: ".local/post.jpg", fullPage: true });
  const original = await caption.inputValue();
  assert.match(original, /Amalfi days/);
  await click("New suggestion");
  assert.notEqual(await caption.inputValue(), original);
  await click("Mosaic");
  await click("Choose photos");
  await click("Photo 1");
  await click("Photo 5");
  await click("Done");
  assert.equal(await p.locator(".postThumbs img").count(), 4);
  await caption.fill("Private post ✨");
  await click("Explore");
  await p.waitForTimeout(250);
  await click("Post");
  assert.equal(await caption.inputValue(), "Private post ✨");
  assert.equal(
    await p.locator(".postLayouts [aria-pressed=true]").innerText(),
    "Mosaic",
  );
  await click("Single");
  assert.equal(await p.locator(".postThumbs img").count(), 1);
  await click("Choose photos");
  await click("Photo 3");
  await click("Done");
  assert.deepEqual(await dimensions(), [2160, 2700]);
  const download = p.waitForEvent("download");
  await click("Save image");
  const file = await download;
  assert.equal(file.suggestedFilename(), "Snapestry-post.jpg");
  const bytes = await readFile(await file.path());
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  assert.equal(
    bytes.toString("base64"),
    (await preview.getAttribute("src")).split(",")[1],
  );
  await click("Your events");
  assert.deepEqual(await p.evaluate(() => window.watermarks), []);
  await open("Barcelona weekend");
  await click("Post");
  assert.deepEqual(await dimensions(), [1080, 1350]);
  assert.deepEqual(await p.evaluate(() => [...new Set(window.watermarks)]), [
    "Snapestry",
  ]);
  assert.match(await caption.inputValue(), /Barcelona weekend/);
  await p.setViewportSize({ width: 1280, height: 840 });
  await p.screenshot({ path: ".local/post-wide.jpg", fullPage: true });
  await click("Explore");
  const photos = p.locator(".grid img");
  const favourite = await photos.last().getAttribute("src");
  await photos.last().click();
  await click("Favourite");
  await p.getByText("Favourite cover", { exact: true }).waitFor();
  await click("Close");
  await photos.first().click();
  await click("Hide from my book");
  await p.getByText("Show in my book", { exact: true }).waitFor();
  await click("Close");
  await click("Post");
  await dimensions();
  const picks = p.locator(".postThumbs img");
  assert.equal(await picks.count(), 3);
  assert.equal(await picks.first().getAttribute("src"), favourite);
  await p.addInitScript(() => {
    window.exportsSent = [];
    window.ReactNativeWebView = {
      postMessage(raw) {
        const { type, url } = JSON.parse(raw);
        if (type === "share" || type === "save")
          window.exportsSent.push([
            type,
            url === document.querySelector(".paper img").src,
          ]);
      },
    };
  });
  await p.reload();
  await open("Amalfi days");
  await click("Post");
  await dimensions();
  await click("Share image");
  await click("Save image");
  assert.deepEqual(await p.evaluate(() => window.exportsSent), [
    ["share", true],
    ["save", true],
  ]);
  assert.deepEqual(errors, []);
  console.log(
    "Instagram post layouts, drafts, phone widths and JPEG export passed",
  );
} finally {
  await browser.close();
}
