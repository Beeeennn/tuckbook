import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const field = (name) => page.getByLabel(name, { exact: true });
async function plan(tier) {
  await click("Settings");
  await page.getByRole("combobox", { name: "Demo plan" }).selectOption(tier);
  await page.waitForFunction(
    (value) =>
      document.querySelector("dialog .planSummary select")?.value === value,
    tier,
  );
  await click("Close");
}
async function exportPage(message) {
  await click("Export");
  await page.getByText(message).waitFor();
  const download = page.waitForEvent("download");
  await click("Save this page · 4:5");
  const bytes = await readFile(await (await download).path());
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/jpeg;base64," + data;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, bytes.toString("base64"));
}
try {
  await page.goto(pathToFileURL("Snapestry-Demo.htm").href);
  await plan("plus");
  await page
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  await click("Post");
  assert.deepEqual(
    await page.getByAltText("Instagram post preview").evaluate(async (img) => {
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }),
    [2160, 2700],
  );
  await click("Your events");
  await page.locator("header .libraryButton").click();
  await click("Create new");
  await click("Scrapbook");
  for (const name of ["Barcelona weekend", "Summer in Paris"]) {
    await page
      .locator(".eventChoices button")
      .filter({ hasText: name })
      .click();
  }
  await click("Start blank page · 2");
  await field("Project name").fill("Two cities");
  await click("Photo");
  await field("Photos from").selectOption({ label: "Summer in Paris" });
  await click("Choose photo 1");
  assert.deepEqual(
    await exportPage(/Your plan includes watermark-free HD/),
    [2160, 2700],
  );
  await click("Save project");
  await button("Saved").waitFor();
  await click("Close");
  await plan("free");
  await click("Open Two cities");
  await click("Edit scrapbook");
  await page.getByText(/This page uses free events/).waitFor();
  assert.deepEqual(
    await exportPage(/standard resolution with a Snapestry watermark/),
    [1080, 1350],
  );
  await click("Close");
  await click("Your events");
  await plan("pro");
  await click("New event");
  await field("Event name").fill("Credit trip");
  await page.getByText("Add a rough area for your map (optional)").click();
  await page
    .getByPlaceholder("Town, city, or rough area (optional)")
    .fill("London");
  await field("Use a Premium Event credit").check();
  await click("Use credit & create");
  await page.getByText(/0 \/ 120 photos/).waitFor();
  await click("Your events");
  await click("Settings");
  await page.getByText(/2 of 2 free events left/).waitFor();
  await page.getByText(/1 of 2 Premium Event credits left/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Plus exports, saved work after cancellation and Pro creation passed",
  );
} finally {
  await browser.close();
}
