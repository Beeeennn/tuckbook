import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await launch();
const p = await browser.newPage();
p.setDefaultTimeout(5000);
p.on("pageerror", (e) => console.log(e.message));
try {
  await p.goto(pathToFileURL(process.argv[2] || "Snapestry.html").href);
  await p.waitForSelector(".marker img");
  await p.waitForTimeout(500);
  assert(
    await p
      .locator(".marker img")
      .first()
      .evaluate((x) => x.naturalWidth > 0),
  );
  await p.screenshot({ path: ".local/file.jpg" });
  await p.locator(".card").filter({ hasText: "Amalfi days" }).first().click();
  await p.locator(".grid button").nth(2).click();
  await p.getByText("Favourite", { exact: true }).click();
  await p.getByText("Favourite cover").waitFor();
  await p.reload();
  await p.locator(".card").filter({ hasText: "Amalfi days" }).first().click();
  await p.locator(".grid b").waitFor();
  console.log("Standalone photos, favourite and persistence passed");
} finally {
  await browser.close();
}
