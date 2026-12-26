import { launch } from "./launch.mjs";
import { mount } from "./harness.mjs";
import assert from "node:assert/strict";
const browser = await launch(),
  ctx = await mount(browser),
  p = await ctx.newPage(),
  errors = [];
p.setDefaultTimeout(5500);
p.on("pageerror", (err) => errors.push(err.message));
p.on("dialog", (d) => d.accept());
const click = async (text) =>
  p.getByRole("button", { name: text, exact: true }).click();
const get = (t) => p.getByText(t, { exact: true }).first();
try {
  await p.goto("http://127.0.0.1:4173");
  await p.waitForSelector(".marker");
  await click("Explore Barcelona");
  await get("Zoom to location").click();
  await click("List");
  await p.locator(".card").filter({ hasText: "Amalfi days" }).first().click();
  await p.locator(".grid button").nth(1).click();
  await click("Favourite");
  await get("Favourite cover").waitFor();
  await click("Hide from my book");
  await get("Show in my book").waitFor();
  await click("Close");
  const gallery = () =>
    p
      .locator(".grid img")
      .evaluateAll((images) => images.map((img) => img.src));
  const before = await gallery();
  await click("My scrapbook");
  await p.waitForSelector(".paper img[src]");
  const coverBefore = await p.locator(".bookPreview img").getAttribute("src");
  await click("Crop cover photo");
  await click("Fit whole photo");
  await p.getByAltText("Crop preview").evaluate((img) => img.decode());
  await click("Zoom out of photo");
  await p.getByText("80%", { exact: true }).waitFor();
  await click("Apply crop");
  await p.waitForFunction(
    (old) => document.querySelector(".bookPreview img").src !== old,
    coverBefore,
  );
  const cropped = await p.locator(".bookPreview img").getAttribute("src");
  await click("Explore");
  await p.locator(".grid img").first().waitFor();
  assert.deepEqual(await gallery(), before);
  await click("My scrapbook");
  await p.waitForSelector(".bookPreview img[src]");
  assert.equal(
    await p.locator(".bookPreview img").getAttribute("src"),
    cropped,
  );
  await click("Next page");
  await click("Crop photo 1");
  await click("Fit whole photo");
  await click("Apply framing & caption");
  await p.locator(".strip button").first().click();
  assert.equal(
    await p
      .getByRole("button", { name: "Fit whole photo" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.getByPlaceholder("Photo caption").fill("A sunny day");
  await click("Apply framing & caption");
  await p.waitForTimeout(400);
  await p.screenshot({ path: ".local/editor.jpg" });
  await click("Export pages");
  const download = p.waitForEvent("download");
  await click("Save images");
  const file = await download;
  assert(file.suggestedFilename().endsWith(".jpg"));
  await click("Your events");
  await p
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  await click("Invite");
  const url = await p.locator("dialog input").inputValue();
  await click("Close");
  const guest = await ctx.newPage();
  guest.setDefaultTimeout(5000);
  await guest.goto(url);
  await guest.getByLabel("Display name").fill("Alice");
  await guest.getByLabel("Passcode").fill("2468");
  await guest.getByText("Continue as guest").click();
  await guest.locator("input[type=file]").setInputFiles("public/photos/0.jpg");
  await guest.getByText("Add photo", { exact: true }).click();
  await guest.getByText(/Photos added/).waitFor();
  await guest.close();
  await p.bringToFront();
  await p.getByText(/5 \/ 24 photos/).waitFor();
  await click("Upgrade");
  await click("Simulate £1.99 purchase");
  await p.getByText(/5 \/ 120 photos/).waitFor();
  await click("Your events");
  await click("New event");
  await p.getByLabel("Event name").fill("A birthday");
  await p.getByText("Add a rough area for your map (optional)").click();
  await p
    .getByPlaceholder("Town, city, or rough area (optional)")
    .fill("London");
  await click("Create event");
  await get("A birthday").waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: ".local/new.jpg" });
  assert.deepEqual(errors, []);
  console.log(
    "Passed map, list, cover, exclusion, caption, JPEG download, guest upload, upgrade and creation",
  );
} finally {
  console.log(errors);
  await browser.close();
}
