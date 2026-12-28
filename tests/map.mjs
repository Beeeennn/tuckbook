import { launch } from "./launch.mjs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const browser = await launch();
const p = await browser.newPage({ viewport: { width: 1350, height: 860 } });
p.setDefaultTimeout(6000);
const errors = [];
p.on("pageerror", (err) => errors.push(err.message));
const button = (name) => p.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const point = async () =>
  p.locator('[data-anchor="Positano0"]').evaluate((el) => {
    const m = document.querySelector(".atlas g[transform]").getCTM();
    const pos = new DOMPoint(14.48, 40.63).matrixTransform(m);
    const left = parseFloat(el.style.left),
      top = parseFloat(el.style.top);
    return { left, top, err: Math.hypot(pos.x - left, pos.y - top) };
  });
try {
  await p.goto(pathToFileURL("Snapestry-Demo.htm").href);
  await p.waitForSelector('[data-anchor="Positano0"]');
  await p.waitForTimeout(250);
  const before = await point();
  const area = await p.locator(".world").boundingBox();
  await p.mouse.move(area.x + 150, area.y + 155);
  await p.mouse.down();
  await p.mouse.move(area.x + 60, area.y + 335, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(200);
  const after = await point();
  assert(before.err < 0.05 && after.err < 0.05);
  assert(
    Math.abs(after.left - before.left + 90) < 0.05 &&
      Math.abs(after.top - before.top - 180) < 0.05,
  );
  await click("Fit all events");
  await click("Zoom in");
  await click("Zoom in");
  await click("Zoom in");
  await p.waitForTimeout(100);
  assert((await point()).err < 0.05);
  assert.equal(
    await p.getByRole("button", { name: "Explore Barcelona" }).count(),
    1,
  );
  await click("Fit all events");
  // Grouping can change a Polaroid's tilt, so measure along its own edge.
  const photoWidth = () =>
    p.locator('[data-anchor="Positano0"] img').evaluate((img) => {
      const matrix = new DOMMatrix(
        getComputedStyle(img.parentElement).transform,
      );
      return img.offsetWidth * Math.hypot(matrix.a, matrix.b);
    });
  const originalWidth = await photoWidth();
  const size = p.getByRole("slider", { name: "Map photo size" });
  await click("Settings");
  assert.equal(await size.inputValue(), "100");
  await size.press("End");
  assert.equal(await size.inputValue(), "150");
  assert(Math.abs((await photoWidth()) / originalWidth - 1.5) < 0.01);
  assert((await point()).err < 0.05);
  await click("Plain markers");
  await p.waitForSelector(".marker.plain");
  assert.equal(await size.count(), 0);
  await click("Photos");
  assert.equal(await size.inputValue(), "150");
  await p.getByText("Choose a map cover", { exact: true }).click();
  await click("Map cover 2");
  await p.waitForSelector(".pinChoices [aria-pressed=true]");
  await click("Close");
  await p.reload();
  await p.waitForSelector(".marker img");
  assert(Math.abs((await photoWidth()) / originalWidth - 1.5) < 0.01);
  await click("Settings");
  await size.press("Home");
  assert(Math.abs((await photoWidth()) / originalWidth - 0.7) < 0.01);
  await click("Reset to 100%");
  assert.equal(await size.inputValue(), "100");
  assert(Math.abs((await photoWidth()) - originalWidth) < 0.01);
  await click("Close");
  const src = async (sel) => p.locator(sel).first().getAttribute("src");
  assert.notEqual(
    await src('[data-anchor="Positano0"] img'),
    await src(".card img"),
  );
  await click("New event");
  await p.getByLabel("Event name").fill("Test address");
  await p.getByText("Add a rough area for your map (optional)").click();
  await p.getByLabel("Street address").fill("12 Example Street");
  await p.getByLabel("Postcode / ZIP").fill("ZX1 1XX");
  await p.route("https://photon.komoot.io/**", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        features: [
          {
            geometry: { coordinates: [-1.276581, 51.751234] },
            properties: {
              city: "Oxford",
              country: "United Kingdom",
              street: "Example Street",
              housenumber: "12",
              postcode: "ZX1 1XX",
            },
          },
        ],
      },
    }),
  );
  await click("Find area");
  await p.locator(".addressOption").click();
  await click("Create event");
  await p.getByText(/12 Example Street, Oxford, ZX1 1XX/).waitFor();
  await click("Manage event");
  await click("Edit event");
  await p.getByText("Add a rough area for your map (optional)").click();
  assert.equal(await p.getByLabel("Longitude").inputValue(), "-1.276581");
  assert.equal(await p.getByLabel("Latitude").inputValue(), "51.751234");
  await p.getByLabel("Street address").fill("16 Example Street");
  await click("Save changes");
  await p.getByText(/16 Example Street, Oxford, ZX1 1XX/).waitFor();
  await click("Your events");
  // A newer Spanish address must not inherit Barcelona's existing events.
  await click("New event");
  await p.getByLabel("Event name").fill("Madrid dinner");
  await p.getByText("Add a rough area for your map (optional)").click();
  await p
    .getByPlaceholder("Town, city, or rough area (optional)")
    .fill("Madrid");
  await p.getByLabel("Street address").fill("Plaza Mayor");
  await p.getByLabel("Latitude").fill("40.41536");
  await p.getByLabel("Longitude").fill("-3.70740");
  await click("Create event");
  await p.getByText(/Plaza Mayor, Madrid/).waitFor();
  await click("Your events");
  await button("Explore Madrid").waitFor();
  await p.waitForTimeout(250);
  const checkSpain = async () => {
    assert.equal(
      await button("Explore Barcelona").count(),
      1,
      "Barcelona must keep its own marker",
    );
    assert.equal(await button("Explore Madrid").locator("b").count(), 0);
    assert.equal(
      await button("Explore Barcelona").locator("b").innerText(),
      "2",
    );
    for (const [city, lng, lat] of [
      ["Madrid", -3.7074, 40.41536],
      ["Barcelona", 2.175, 41.385],
    ]) {
      const error = await button("Explore " + city).evaluate(
        (el, [x, y]) => {
          const m = document.querySelector(".atlas g[transform]").getCTM();
          const projected = new DOMPoint(x, y).matrixTransform(m);
          return Math.hypot(
            projected.x - parseFloat(el.style.left),
            projected.y - parseFloat(el.style.top),
          );
        },
        [lng, lat],
      );
      assert(error < 0.05, city + " marker is misplaced");
    }
  };
  await checkSpain();
  await click("Explore Barcelona");
  assert.equal(await p.locator("dialog .preview").count(), 2);
  await click("All events in Spain");
  assert.equal(await p.locator("dialog .preview").count(), 3);
  await click("Back to this marker");
  await click("Zoom to location");
  await p.waitForFunction(
    () =>
      document.querySelectorAll('[aria-label="Explore Barcelona"]').length ===
      2,
  );
  await click("Fit all events");
  await checkSpain();
  await click("Settings");
  await size.press("Home");
  await p.getByLabel("Switch account").selectOption("leo");
  await p.waitForSelector(".marker img");
  await click("Settings");
  assert.equal(await size.inputValue(), "100");
  await click("Close");
  assert.equal(
    await src('[data-anchor="Positano0"] img'),
    await src(".card img"),
  );
  await click("New event");
  await p.getByLabel("Event name").fill("Unplaced album");
  await click("Create event");
  await p.locator("h1").filter({ hasText: "Unplaced album" }).waitFor();
  await click("Your events");
  await click("Add to map");
  await p
    .getByPlaceholder("Town, city, or rough area (optional)")
    .fill("London");
  await click("Save changes");
  await p
    .locator(".card")
    .filter({ hasText: "Unplaced album" })
    .getByText("London, United Kingdom")
    .waitFor();
  await click("Zoom in");
  await click("Zoom in");
  await button("Explore London").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Map anchoring, grouping, pin styles, private pin photos, simulated address lookup and edit passed",
  );
} finally {
  await browser.close();
}
