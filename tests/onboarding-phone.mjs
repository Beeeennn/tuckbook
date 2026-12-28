import { launch } from "./launch.mjs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const b = await launch();
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("requestfailed", (r) => errors.push(r.url().slice(0, 80)));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status());
  });
  const tap = (name) => p.getByRole("button", { name, exact: true }).tap();
  await p.goto(pathToFileURL("Snapestry.html").href);
  await tap("Settings");
  await tap("Replay intro");
  for (const [i, name] of [
    "See how Snapestry works",
    "New event",
    "Next",
    "Open Weekend trip",
    "Preview with sample photos",
    "My scrapbook",
    "Next",
  ].entries()) {
    await tap(name);
    const n = i + 1;
    await p.getByText(n + " of 7", { exact: true }).waitFor();
    await p.waitForTimeout(180);
    const box = (s) => p.locator(s).first().boundingBox();
    const tip = await box(".spotTip");
    assert(tip.y >= 0 && tip.y + tip.height <= 844);
    console.log(n, tip);
    if (n === 3) {
      const card = await box(".tourScene .card");
      assert(Math.abs(card.y - tip.y - tip.height - 24) < 2);
    }
    if (n === 5)
      assert(tip.y + tip.height < (await box(".introStack small")).y);
    if (n === 4 || n === 6) {
      const controls = await p
        .locator(".spotlight button:enabled")
        .evaluateAll((els) =>
          els
            .filter((e) => !e.closest("[inert]") && e.offsetWidth)
            .map((e) => e.innerText.trim()),
        );
      assert.deepEqual(controls, [
        n === 4 ? "Preview with sample photos" : "Next",
        "Skip tutorial",
      ]);
      const target = await box(
        n === 4 ? ".previewPhotos" : ".inviteActions .primary",
      );
      assert.deepEqual(await box(".tourCutout"), target);
      assert.match(
        await p
          .locator(".tourCutout")
          .evaluate((e) => getComputedStyle(e).boxShadow),
        /0\.52/,
      );
      for (const selector of [
        ".tourEvent .row .soft",
        ".tabs button:nth-child(2)",
        ".spotTip p",
        n === 4 ? ".tourEvent .row.wrap button" : ".previewInvite",
        ".sampleSpread",
      ].slice(0, n === 4 ? 4 : 5)) {
        const rect = await box(selector);
        await p.touchscreen.tap(
          rect.x + rect.width / 2,
          rect.y + rect.height / 2,
        );
        assert.equal(await p.getByText(n + " of 7").count(), 1);
      }
      await p.goBack();
      await p.getByText(i + " of 7", { exact: true }).waitFor();
      await tap(name);
    }
  }
  await tap("Your events");
  await p.locator(".eventTray").waitFor();
  await tap("New event");
  await p.getByText("Add a rough area for your map (optional)").tap();
  await p.locator("input[name=venue]").scrollIntoViewIfNeeded();
  const metrics = await p
    .locator(".advanced .locationPicker")
    .first()
    .evaluate((el) => {
      const input = el.querySelector("[name=venue]"),
        style = getComputedStyle(input),
        ctx = document.createElement("canvas").getContext("2d");
      ctx.font = style.font;
      return {
        overflow: [el, ...el.querySelectorAll("label,input,button")]
          .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.outerHTML.slice(0, 70)),
        gap:
          input.parentElement.getBoundingClientRect().top -
          el.querySelector(":scope > button.link").getBoundingClientRect()
            .bottom,
        room:
          input.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight) -
          ctx.measureText(input.placeholder).width,
      };
    });
  console.log(metrics, errors);
  assert.deepEqual(metrics.overflow, []);
  assert(metrics.gap >= 8 && metrics.room > 0);
  await p.getByText("Only people invited to this event can see it.").waitFor();
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
