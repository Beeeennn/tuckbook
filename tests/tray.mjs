import { launch } from "./launch.mjs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await launch();
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  p.setDefaultTimeout(4500);
  const click = (n) => p.getByRole("button", { name: n, exact: true }).click();
  const tray = p.locator(".eventTray"),
    toggle = p.locator(".trayToggle"),
    rail = p.locator("#event-strip");
  const height = () => p.locator(".world").evaluate((el) => el.clientHeight);
  await p.goto(pathToFileURL("Snapestry-Demo.htm").href);
  await toggle.waitFor();
  for (const [width, h] of [
    [1360, 850],
    [320, 568],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height: h });
    await p.waitForTimeout(220);
    await p.screenshot({ path: ".local/tray" + width + ".jpg" });
    const bounds = await tray.boundingBox();
    assert.equal(Math.round(bounds.y + bounds.height), h);
    assert.equal(Math.round(bounds.width), width);
    assert(
      await rail
        .locator(".card")
        .first()
        .evaluate((el) => {
          const img = el.querySelector("img").getBoundingClientRect(),
            title = el.querySelector("strong").getBoundingClientRect();
          return (
            title.top > img.bottom - 4 &&
            el.querySelectorAll("small").length === 2
          );
        }),
    );
    const start = await height();
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert(!(await rail.isVisible()));
    assert((await height()) > start + 100);
    await toggle.click();
  }
  assert(
    await rail.evaluate(
      (el) =>
        el.scrollWidth > el.clientWidth && el.scrollHeight <= el.clientHeight,
    ),
  );
  await rail.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await p.waitForTimeout(300);
  const saved = await rail.evaluate((el) => el.scrollLeft);
  await rail.locator(".card").last().click();
  await click("Your events");
  await p.waitForTimeout(250);
  assert(Math.abs(saved - (await rail.evaluate((el) => el.scrollLeft))) < 5);
  await toggle.tap();
  await click("List");
  assert.equal(await p.locator(".list .card").count(), 6);
  await click("Map");
  assert(!(await rail.isVisible()));
  await toggle.tap();
  assert(await rail.isVisible());
  for (const name of ["Light", "Dark", "Scrapbook"]) {
    await click("Settings");
    await p.getByRole("radio", { name, exact: true }).check();
    await p.waitForSelector(".appearance:enabled");
    const art = (selector, pseudo = null) =>
      p
        .locator(selector)
        .first()
        .evaluate(
          (el, after) => getComputedStyle(el, after).backgroundImage,
          pseudo,
        );
    const expected = await art(".mapSizePreview > div", "::after");
    assert.match(expected, /data:image\/svg/);
    const ratio = await p
      .locator(".mapSizePreview > div")
      .evaluate((el) => getComputedStyle(el, "::after").aspectRatio);
    assert.equal(ratio, name === "Scrapbook" ? "40 / 48" : "1 / 1");
    await click("Plain markers");
    assert.equal(await art(".marker.plain .mapPin"), expected);
    await click("Photos");
    await click("Close");
    assert.equal(
      await art(".marker:not(.plain,.compact)", "::after"),
      expected,
    );
    await click("Show whole world");
    assert.equal(await art(".marker.compact .mapPin"), expected);
    assert.equal(await p.locator(".marker.compact b").first().innerText(), "6");
    await click("Fit all events");
    assert(
      await rail.evaluate(
        (el) =>
          el.scrollHeight <= el.clientHeight && el.scrollWidth > el.clientWidth,
      ),
    );
    assert(
      await rail.locator(".card").evaluateAll((cards) =>
        cards.every((card) => {
          const lines = card.querySelectorAll("strong,small");
          return (
            lines.length === 3 &&
            lines[2].getBoundingClientRect().bottom <=
              card.getBoundingClientRect().bottom
          );
        }),
      ),
      name + " should show each title, location and date",
    );
  }
  await rail.evaluate((el) => (el.scrollLeft = 0));
  const cdp = await p.context().newCDPSession(p);
  const railBox = await rail.boundingBox();
  const swipe = (type, x) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: railBox.y + 55 }] : [],
    });
  await swipe("touchStart", 320);
  await swipe("touchMove", 230);
  await swipe("touchMove", 80);
  await swipe("touchEnd");
  await p.waitForFunction(
    () => document.getElementById("event-strip").scrollLeft > 60,
  );
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  const box = await toggle.boundingBox();
  const drag = async (type, y) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y ? [{ x: box.x + 40, y }] : [],
    });
  await drag("touchStart", box.y + 12);
  await drag("touchMove", box.y + 65);
  await drag("touchEnd");
  await p.waitForTimeout(150);
  assert(!(await rail.isVisible()));
  const desktop = await browser.newPage({
    viewport: { width: 960, height: 830 },
    reducedMotion: "reduce",
  });
  desktop.setDefaultTimeout(4500);
  await desktop.goto(pathToFileURL("Snapestry-Demo.htm").href);
  const arrow = (direction) =>
    desktop.getByRole("button", { name: "Scroll events " + direction });
  await arrow("right").click();
  await desktop.waitForFunction(
    () => document.getElementById("event-strip").scrollLeft > 0,
  );
  await arrow("left").click();
  await desktop.waitForFunction(
    () => document.getElementById("event-strip").scrollLeft === 0,
  );
  await desktop.locator("#event-strip").hover();
  await desktop.mouse.wheel(0, 130);
  await desktop.waitForFunction(
    () => document.getElementById("event-strip").scrollLeft > 0,
  );
  await desktop.setViewportSize({ width: 320, height: 568 });
  assert(
    await desktop
      .locator(".trayToggle")
      .evaluate((el) => el.offsetHeight <= 44),
    "Keep the tray title on one line at narrow desktop widths",
  );
  console.log(
    "Horizontal event tray, touch, arrows, wheel, collapse, return position, tacks and List passed",
  );
} finally {
  await browser.close();
}
