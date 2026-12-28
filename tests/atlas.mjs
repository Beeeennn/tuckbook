import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import fs from "node:fs";
const b = await launch();
const page = await b.newPage({ viewport: { width: 1400, height: 880 } });
const click = (name) => page.getByRole("button", { name, exact: true }).click();
page.setDefaultTimeout(6000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
async function capture(name) {
  if (process.env.ATLAS_PREVIEW) {
    fs.mkdirSync(".local", { recursive: true });
    await page.screenshot({ path: ".local/" + name + ".jpg" });
  }
}
const names = async (type) => page.locator(".atlas ." + type).allTextContents();
async function focus(x, y) {
  await click("Show whole world");
  await page.waitForTimeout(120);
  const area = await page.locator(".world").boundingBox();
  const z = await page
    .locator(".atlas g[transform]")
    .evaluate((g) => g.getCTM().a);
  const cx = area.x + area.width / 2,
    cy = area.y + area.height / 2;
  await page.mouse.move(cx - 82, cy - 15);
  await page.mouse.down();
  await page.mouse.move(cx - 82 - x * z, cy - 15 + 1.37 * y * z);
  await page.mouse.up();
  for (let scale = z; scale < 18; scale *= 1.65) await click("Zoom in");
  await page.waitForTimeout(120);
}
try {
  await page.goto(pathToFileURL("Snapestry-Demo.htm").href);
  await page.waitForSelector(".marker");
  await page.waitForTimeout(250);
  await capture("europe");
  await click("Show whole world");
  await page.waitForTimeout(200);
  await capture("world");
  assert.equal(await page.locator(".state-lines").count(), 0);
  await focus(-98, 39);
  await click("Zoom out");
  await page.waitForSelector(".state-lines");
  await page.waitForSelector(".great-lakes");
  await capture("states");
  await click("Show whole world");
  const countries = await names("country");
  console.log("Overview", countries);
  for (const name of ["CANADA", "BRAZIL", "CHINA", "AUSTRALIA", "ANTARCTICA"])
    assert(countries.includes(name), name);
  for (const [city, x, y] of [
    ["Tokyo", 139.69, 35.69],
    ["New York", -74, 40.71],
    ["Nairobi", 36.82, -1.29],
    ["Rio de Janeiro", -43.19, -22.91],
    ["Sydney", 151.2, -33.86],
    ["Cape Town", 18.42, -33.92],
    ["Toronto", -79.38, 43.65],
  ]) {
    await focus(x, y);
    const namesHere = await names("city");
    console.log(city, namesHere.slice(0, 6));
    await capture(city);
    assert(namesHere.includes(city), city);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await focus(-105, 39);
  await page.waitForSelector(".state-lines");
  await capture("statesMobile");
  await focus(139.69, 35.69);
  assert.equal(await page.locator(".state-lines").count(), 0);
  await capture("mobileTokyo");
  assert(
    await page.locator("text.city").filter({ hasText: "Tokyo" }).isVisible(),
  );
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
