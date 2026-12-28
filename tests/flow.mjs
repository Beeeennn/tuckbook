import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const b = await launch();
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }),
    p = await ctx.newPage(),
    url = pathToFileURL("Snapestry.html").href;
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => console.log(e.message));
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.goto(url);
  await p
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  const checkTape = async (expected) => {
    const tape = await p
      .locator(".grid button")
      .evaluateAll((els) =>
        els.map((el) => getComputedStyle(el, "::before").content !== "none"),
      );
    assert(tape.length > 1);
    assert(tape.every((hasTape) => hasTape === expected));
  };
  await checkTape(true);
  await click("Invite");
  const link = await p.locator("dialog input").inputValue();
  const g = await ctx.newPage();
  g.setDefaultTimeout(6000);
  await g.goto(link);
  await g.getByLabel("Display name").fill("Jess");
  await g.getByLabel("Passcode").fill("2468");
  await g.getByText("Continue as guest").click();
  await g.locator("input[type=file]").setInputFiles("public/photos/2.jpg");
  await g.getByText("Add photo", { exact: true }).click();
  await g.getByText(/Photos added/).waitFor();
  g.on("dialog", async (d) => {
    if (d.type() === "prompt") await d.accept("Jessica");
    else await d.accept();
  });
  await g.getByText("Register & claim photos").click();
  await g.waitForSelector(".card");
  await g.locator(".card").first().click();
  assert.equal(await g.locator(".grid button").count(), 5);
  await g.close();
  await p.bringToFront();
  await p.getByLabel("Close", { exact: true }).click();
  await p.getByText(/5 \/ 24 photos/).waitFor();
  await click("Your events");
  await p.getByLabel("Settings", { exact: true }).click();
  const appearance = (name) => p.getByRole("radio", { name, exact: true });
  assert(await appearance("Scrapbook").isChecked());
  for (const name of ["Light", "Dark", "Scrapbook", "Light", "Dark"]) {
    await appearance(name).check();
    await p.waitForSelector("html[data-theme=" + name.toLowerCase() + "]");
    await p.waitForSelector(".appearance:enabled");
  }
  await p.reload();
  await p.locator(".card").first().waitFor();
  await p.waitForSelector("html[data-theme=dark]");
  await p.getByLabel("Settings", { exact: true }).click();
  await appearance("Light").check();
  await p.waitForSelector(".appearance:enabled");
  await p.reload();
  await p.locator(".card").first().waitFor();
  await p.waitForSelector("html[data-theme=light]");
  await p
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  await checkTape(false);
  await click("Your events");
  await p.getByLabel("Settings", { exact: true }).click();
  assert(await appearance("Light").isChecked());
  await p.getByLabel("Switch account").selectOption("leo");
  await p.waitForSelector("html[data-theme=scrapbook]");
  await p
    .locator(".card")
    .filter({ hasText: "Barcelona weekend" })
    .first()
    .click();
  assert.equal(await p.locator(".grid button").count(), 5);
  await click("Your events");
  await p.getByLabel("Settings", { exact: true }).click();
  await click("Replay intro");
  await click("See how Snapestry works");
  await p.getByRole("button", { name: "New event" }).click();
  assert.equal(await p.getByLabel("Event name").inputValue(), "Weekend trip");
  assert.equal(
    await p.getByLabel("Rough area (optional)").inputValue(),
    "Paris",
  );
  await p
    .locator(".spotTarget input[type=file]")
    .dispatchEvent("cancel", { bubbles: true });
  await click("Next");
  await p.getByRole("button", { name: "Open Weekend trip" }).click();
  await click("Preview with sample photos");
  await click("My scrapbook");
  await click("Next");
  await p.getByText("7 of 7").waitFor();
  assert.equal(await p.getByText("Save demo album").count(), 0);
  await click("Your events");
  await p.locator(".eventTray").waitFor();
  assert.equal(
    await p.locator(".card").filter({ hasText: "Weekend trip" }).count(),
    0,
  );
  await p.getByLabel("New event").click();
  await p.getByLabel("Event name").fill("Outside the city list");
  await p.getByText("Add a rough area for your map (optional)").click();
  await p
    .getByPlaceholder("Town, city, or rough area (optional)")
    .fill("Oxford");
  await p.getByLabel("Country").fill("United Kingdom");
  await click("Choose on map");
  await click("Use this area");
  await click("Create event");
  await p
    .getByRole("heading", { name: "Outside the city list", exact: true })
    .waitFor();
  console.log(
    "File guest upload, shared photos, account switch, appearance preferences and map picker passed",
  );
} finally {
  await b.close();
}
