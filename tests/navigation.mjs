import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await launch();
const p = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});
p.setDefaultTimeout(5000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const click = (name) => p.getByRole("button", { name, exact: true }).click();
const url = pathToFileURL("Snapestry.html").href;
async function back(selector) {
  await p.goBack();
  assert.equal(p.url(), url);
  await p.waitForSelector(selector);
}
try {
  await p.goto("about:blank#outside");
  await p.goto(url);
  const pin = p.locator('[data-anchor="Positano0"] strong');
  await pin.waitFor();
  assert.equal(await pin.textContent(), "Amalfi days");
  await click("List");
  await p.locator(".card").filter({ hasText: "Amalfi days" }).first().click();
  await p.locator(".grid button").first().click();
  await p.locator("dialog").waitFor();
  await back("body:not(:has(dialog)) .event");
  await click("My scrapbook");
  await click("Post");
  await back(".bookPreview");
  await back(".event .grid");
  await back(".home.list");
  await back(".marker");
  await click("New event");
  await p.getByText("Add a rough area for your map (optional)").click();
  await click("Choose on map");
  await back("dialog:not(:has(.picker))");
  await back("body:not(:has(dialog)) .home");
  await click("Scrapbooks");
  await click("Create new");
  await click("Scrapbook");
  await back("dialog .kindChoice");
  await back("body:not(:has(dialog)) .library");
  await click("Create new");
  await click("Scrapbook");
  await p.locator(".eventChoices button").filter({ hasText: "Amalfi" }).click();
  await click("Start blank page · 1");
  await p.getByLabel("Project name").fill("Still editing");
  await click("Polaroid");
  await back(".workshop:not(:has(dialog))");
  p.once("dialog", (d) => d.dismiss());
  await back(".workshop");
  assert.equal(
    await p.getByLabel("Project name").inputValue(),
    "Still editing",
  );
  p.once("dialog", (d) => d.accept());
  await back("body:not(:has(dialog)) .library");
  await back(".home .world");
  await click("Settings");
  await click("Close");
  await p.waitForFunction(() => !history.state?.SnapestryDepth);
  await p.goBack();
  assert.equal(p.url(), "about:blank#outside");
  assert.deepEqual(errors, []);
  console.log(
    "Browser Back passed for photos, tabs, events, list, picker, library dialogs and leaving from home",
  );
} catch (error) {
  console.log(
    p.url(),
    errors,
    await p.evaluate(() => [
      history.state,
      document.body.innerText.slice(0, 180),
    ]),
  );
  throw error;
} finally {
  await browser.close();
}
