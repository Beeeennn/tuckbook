import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const browser = await launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const picker = page.locator(".dateButton");
  const count = async (n) =>
    assert.equal(await page.locator(".card").count(), n);
  const url = pathToFileURL("Snapestry-Demo.htm").href;
  await page.goto(url);
  await picker.waitFor();
  await picker.click();
  await page.getByLabel("From", { exact: true }).fill("2026-09-17");
  await page.getByLabel("To", { exact: true }).fill("2026-09-16");
  assert(await button("Apply dates").isDisabled());
  await page.getByLabel("To", { exact: true }).fill("2026-09-17");
  await button("Apply dates").click();
  await count(1);
  await button("Explore Positano").waitFor();
  await button("List").click();
  await count(1);
  await picker.click();
  await button("Previous month").click();
  await button("22 Aug 2026").click();
  await button("22 Aug 2026").click();
  await button("Apply dates").click();
  await count(2);
  await button("Map").click();
  await button("Explore Barcelona").waitFor();
  await picker.click();
  await button("Last 30 days").click();
  await button("Close").click();
  await count(2);
  await picker.click();
  await page.getByLabel("To", { exact: true }).fill("");
  await button("Apply dates").click();
  await count(3);
  await picker.click();
  await page.getByLabel("From", { exact: true }).fill("2025-04-20");
  await page.getByLabel("To", { exact: true }).fill("2027-10-14");
  await button("Apply dates").click();
  for (const width of [1280, 920, 721, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const box = await picker.boundingBox();
    const actions = await page.locator(".actions").boundingBox();
    assert(box.x + box.width <= width && box.y < 130);
    if (width > 720) assert(box.x + box.width <= actions.x);
  }
  await picker.click();
  await button("All dates").click();
  await count(6);
  await picker.click();
  await page.getByLabel("From", { exact: true }).fill("2030-01-01");
  await button("Apply dates").click();
  await button("Clear filters").click();
  await count(6);
  assert.equal(await picker.innerText(), "All dates");
  console.log(
    "Date range, inclusive overlap, open dates, cancellation, switching views, mobile layout and clearing passed",
  );
} finally {
  await browser.close();
}
