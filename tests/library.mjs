import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await launch();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});
page.setDefaultTimeout(5500);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const field = (name) => page.getByLabel(name, { exact: true });
const library = () => page.locator("header .libraryButton").click();
const shot = (name) =>
  page.screenshot({ path: ".local/library-" + name + ".jpg" });
const pages = () => field("Project page").locator("option").count();
const layers = () => field("Layers").locator("option").count();
async function exportFirstPage(marked) {
  await click("Export");
  await page
    .getByText(
      marked
        ? /This post includes a Snapestry watermark/
        : /whole post watermark-free/,
    )
    .waitFor();
  const download = page.waitForEvent("download");
  await click("Save this page · 4:5");
  return readFile(await (await download).path());
}
const event = (name) =>
  page.locator(".eventChoices button").filter({ hasText: name });
const save = async () => {
  await click("Save project");
  await button("Saved").waitFor();
  await click("Close");
};
try {
  await page.goto(pathToFileURL("Snapestry-Demo.htm").href);
  await page.locator(".libraryButton").waitFor();
  for (const width of [320, 375, 760, 910, 1024, 1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    assert(
      await page
        .locator("header")
        .evaluate(
          (h) =>
            h.scrollWidth <= h.clientWidth &&
            h.querySelector(".logo").getBoundingClientRect().right <=
              h.querySelector(".actions").getBoundingClientRect().left,
        ),
      "header width " + width,
    );
  }
  await shot("home");
  await library();
  await shot("empty");
  await click("Create new");
  await click("Scrapbook");
  assert(await event("Barcelona").first().isDisabled());
  await event("Amalfi").click();
  await click("Start blank page · 1");
  assert.equal(await pages(), 1);
  assert.equal(await layers(), 1);
  await field("Project name").fill("By the sea");
  await shot("blank");
  await click("Polaroid");
  await click("Choose photo 2");
  await click("+ Blank page");
  assert.equal(await pages(), 2);
  assert.equal(await layers(), 1);
  await click("Text");
  await field("Layer text").fill("Day two");
  await save();
  await button("Open By the sea").waitFor();
  await click("Settings");
  await field("Developer mode").click();
  await page.waitForFunction(() =>
    document.querySelector("dialog label:has(input[type=checkbox]:checked)"),
  );
  await click("Close");
  await click("Create new");
  await click("Post");
  await event("Amalfi").click();
  await event("Paris").click();
  await click("Start blank page · 2");
  assert.equal(await pages(), 1);
  assert.equal(await layers(), 1);
  await field("Project name").fill("Trip highlights");
  await click("Photo");
  await field("Photos from").selectOption({ label: "Summer in Paris" });
  await click("Choose photo 2");
  await click("Add events (2)");
  await event("Lisbon").click();
  await click("Add to project · 1");
  assert.equal(await pages(), 1);
  assert.equal(await layers(), 2);
  await click("+ Blank page");
  await click("Date");
  await save();
  await page.reload();
  await library();
  await page.waitForTimeout(320);
  await shot("saved");
  assert.equal(await page.locator(".projectTile").count(), 2);
  await click("Posts");
  assert.equal(await page.locator(".projectTile").count(), 1);
  await click("Open Trip highlights");
  assert.equal(await pages(), 2);
  await button("Add events (3)").waitFor();
  const watermarked = await exportFirstPage(true);
  await click("Next project page");
  await click("Polaroid");
  await field("Photos from").selectOption({ label: "Amalfi days" });
  await click("Choose photo 1");
  await click("Previous project page");
  assert(!(await exportFirstPage(false)).equals(watermarked));
  await click("↶ Undo");
  assert((await exportFirstPage(true)).equals(watermarked));
  await click("Close");
  await page
    .locator(".libraryTabs")
    .getByText("Scrapbooks", { exact: true })
    .click();
  assert.equal(await page.locator(".projectTile").count(), 1);
  await click("Open By the sea");
  await click("View scrapbook");
  const rail = page.locator(".readerRail");
  const indicator = page.locator(".readerControls span");
  await rail.waitFor();
  assert.equal(await indicator.textContent(), "1 / 2");
  const bounds = await rail.boundingBox();
  assert.equal(bounds.width, 390);
  assert.equal(bounds.height, 844);
  assert.equal(await page.locator(".workshop").count(), 0);
  await page.waitForTimeout(240);
  await shot("reading");
  const cdp = await page.context().newCDPSession(page);
  for (const x of [335, 280, 220, 150, 75, 35]) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: x === 335 ? "touchStart" : "touchMove",
      touchPoints: [{ x, y: 360 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForFunction(
    () => document.querySelector(".readerRail").scrollLeft >= 389,
  );
  assert.equal(await indicator.textContent(), "2 / 2");
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(
    () => document.querySelector(".readerRail").scrollLeft === 0,
  );
  await page.mouse.move(180, 300);
  await page.mouse.wheel(0, 160);
  await page.waitForFunction(
    () => document.querySelector(".readerRail").scrollLeft >= 389,
  );
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.waitForTimeout(300);
  await shot("reading-wide");
  assert.equal(await indicator.textContent(), "2 / 2");
  await click("Close reader");
  await click("Edit scrapbook");
  assert.equal(await pages(), 2);
  await click("Next project page");
  await field("Layers").selectOption({ index: 1 });
  assert.equal(await field("Layer text").inputValue(), "Day two");
  await click("Close");
  await click("Your events");
  await page.locator(".world").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Private library, blank books and posts, event sources, pages, filters and reopening passed",
  );
} catch (err) {
  await shot("error");
  throw err;
} finally {
  await browser.close();
}
