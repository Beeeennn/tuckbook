import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await launch();
const p = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});
p.setDefaultTimeout(4500);
const errors = [];
p.on("pageerror", (e) => {
  console.log(e.message);
  errors.push(e.message);
});
p.on("dialog", async (d) => {
  console.log(d.message());
  await d.accept();
});
const btn = (name) => p.getByRole("button", { name, exact: true });
const click = (name) => btn(name).click();
const get = (name) => p.getByLabel(name, { exact: true });
const open = (title) =>
  p.locator(".card").filter({ hasText: title }).first().click();
const shot = (label) => p.screenshot({ path: ".local/" + label + ".jpg" });
const canvas = p.locator(".workStage canvas");
const tick = () => p.waitForTimeout(230);
const state = () =>
  p.evaluate(
    () =>
      new Promise((resolve) => {
        const db = indexedDB.open("snapestry-demo", 1);
        db.onsuccess = () => {
          const r = db.result
            .transaction("state")
            .objectStore("state")
            .get("demo");
          r.onsuccess = () => {
            resolve(r.result.db.users.mia.projects);
            db.result.close();
          };
        };
      }),
  );
try {
  await p.goto(pathToFileURL("Snapestry-Demo.htm").href);
  await open("Amalfi days");
  await click("Post");
  await click("Add events");
  await get("Country").selectOption("Spain");
  await get("With person").selectOption({ index: 1 });
  await get("From").fill("2026-08-21");
  await get("To").fill("2026-08-23");
  await click("Select matches (2)");
  await get("Search events").fill("Tapas");
  await shot("choose");
  await click("Create post · 3");
  await tick();
  await shot("work");
  await get("Project name").fill("Summer diary");
  assert.equal(await get("Project page").locator("option").count(), 3);
  await click("Next project page");
  assert.equal(await btn("Polaroid").count(), 0);
  await click("Previous project page");
  await click("+ Blank page");
  await click("Polaroid");
  const b = await canvas.boundingBox();
  const point = (x, y) => ({
    x: b.x + (x * b.width) / 1000,
    y: b.y + (y * b.height) / 1250,
  });
  async function drag(a, z) {
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(z.x, z.y, { steps: 8 });
    await p.mouse.up();
  }
  await drag(point(500, 625), point(250, 310));
  const tap = async (x, y) => {
    const a = point(x, y);
    await p.touchscreen.tap(a.x, a.y);
  };
  await tap(250, 310);
  await click("Choose photo 2");
  await tap(250, 310);
  await p
    .locator("dialog[open]")
    .last()
    .getByRole("button", { name: "Crop & resize" })
    .click();
  await click("Fit whole photo");
  await p.getByAltText("Crop preview").evaluate((img) => img.decode());
  await click("Zoom out of photo");
  await click("Apply crop");
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ ...point(x, y), id })),
    });
  await touch("touchStart", [
    [200, 310],
    [300, 310],
  ]);
  await touch("touchMove", [
    [205, 295],
    [325, 345],
  ]);
  await touch("touchEnd", []);
  await click("Photo");
  await drag(point(500, 625), point(720, 720));
  await click("String");
  await tap(250, 310);
  await tap(720, 720);
  await click("Pen");
  await drag(point(210, 1100), point(805, 1080));
  await click("Done");
  await click("Text");
  await get("Layer text").fill("Summer 2026");
  await get("Font").selectOption("Courier New");
  await click("Deselect");
  await shot("layers");
  await click("Save project");
  await btn("Saved").waitFor();
  const art = (await state())[0].pages[1].items;
  assert.deepEqual(
    art.map((i) => i.type),
    ["Polaroid", "Photo", "String", "Pen", "Text"],
  );
  assert.equal(art[0].photos[0], "pic6");
  assert.equal(art[0].crops[0].fit, true);
  assert.equal(art[0].crops[0].zoom, 0.8);
  assert(Math.abs(art[0].x - 265) < 7 && art[0].w > 480 && art[0].angle > 10);
  await click("Add events (3)");
  await get("Search events").fill("Paris");
  await p.locator(".eventChoices button").first().click();
  await click("Add to project · 1");
  await click("Save project");
  await btn("Saved").waitFor();
  assert.equal((await state())[0].events.length, 4);
  await p.reload();
  await open("Barcelona weekend");
  await click("My scrapbook");
  await click("My projects (1)");
  await p.locator(".projectEntry button").first().click();
  assert.equal(await get("Project name").inputValue(), "Summer diary");
  await click("Next project page");
  assert.equal(await get("Layers").locator("option").count(), 6);
  await click("Export");
  const download = p.waitForEvent("download");
  await click("Save this page · 4:5");
  assert.equal((await download).suggestedFilename(), "Snapestry-Post-2.jpg");
  await click("Close");
  await click("Settings");
  await get("Developer mode").click();
  await tick();
  assert(await get("Developer mode").isChecked());
  await click("Close");
  await click("Page editor");
  await click("Film ↕");
  await click("Film ↔");
  await get("Film frame").selectOption("1");
  await click("Crop & resize");
  await click("Fit whole photo");
  await click("Apply crop");
  await get("Film frame").selectOption("0");
  await click("Crop & resize");
  assert.equal(
    await btn("Fit whole photo").getAttribute("aria-pressed"),
    "false",
  );
  await click("Apply crop");
  await click("Date");
  await click("Heart");
  await click("Save as preset");
  await get("Preset name").fill("Film day");
  await click("Save preset");
  await click("Save project");
  await btn("Saved").waitFor();
  await click("Close");
  await click("Page editor");
  await click("Presets");
  await click("Film day");
  await p.setViewportSize({ width: 1250, height: 890 });
  await tick();
  await shot("work-wide");
  await click("Save project");
  await btn("Saved").waitFor();
  assert.equal((await state()).length, 3);
  assert.deepEqual(errors, []);
  console.log("Multi-event projects, editor, drafts and presets passed");
} catch (err) {
  await shot("work-error");
  throw err;
} finally {
  await browser.close();
}
