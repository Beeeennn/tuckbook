import { launch } from "./launch.mjs";
const browser = await launch();
import { mount } from "./harness.mjs";
const page = await (await mount(browser)).newPage();
page.on("pageerror", (err) => console.log(err.message));
await page.goto("http://127.0.0.1:4173");
await page.waitForTimeout(700);
for (const [width, height] of [
  [1360, 850],
  [390, 844],
]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(350);
  await page.screenshot({ path: ".local/screen" + width + ".jpg" });
}
await browser.close();
