import assert from "node:assert/strict";
import { resolve } from "node:path";

// Serve the on-disk output only. Public help must also work without JavaScript or an account.
export async function checkPublicPages(browser, origin) {
  const pages = new Map([
    ["/", "One trip.\nEveryone’s photos."],
    ["/privacy", "Privacy policy"],
    ["/support", "Snapestry support"],
    ["/delete-account", "Delete your Snapestry account"],
  ]);
  const page = await browser.newPage({ javaScriptEnabled: false });
  page.setDefaultTimeout(5000);
  const invalid = [];
  const anchors = new Set(),
    targets = new Set();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const content = pages.has(path);
    if (
      url.origin !== origin ||
      !(
        content ||
        /^\/assets\/(site-[\w-]+\.css|(paper|3|18)-[\w-]+\.jpg)$/.test(path)
      )
    ) {
      invalid.push(path);
      return route.abort();
    }
    const file = content
      ? (path === "/" ? "index" : path.slice(1)) + ".html"
      : path.slice(1);
    return route.fulfill({ path: resolve("dist-production", file) });
  });
  try {
    for (const [path, title] of pages) {
      await page.goto(origin + path);
      assert.ok((await page.title()).includes("Snapestry"));
      assert.equal(await page.locator("script,iframe,form").count(), 0);
      assert.equal(await page.locator("h1").count(), 1);
      assert.ok((await page.locator("h1").innerText()).includes(title));
      if (path === "/")
        assert.equal(await page.locator(".prints img").count(), 2);
      assert.ok((await page.locator('a[href="/delete-account"]').count()) > 0);
      assert.equal(await page.locator('a[href="/admin"]').count(), 0);
      assert.ok(
        await page.evaluate(() =>
          Array.from(document.images).every((i) => i.naturalWidth > 0),
        ),
      );
      for (const id of await page
        .locator("[id]")
        .evaluateAll((els) => els.map((el) => el.id)))
        anchors.add(path + "#" + id);
      for (const href of await page
        .locator("a")
        .evaluateAll((els) => els.map((el) => el.href))) {
        const link = new URL(href);
        if (link.origin === origin) {
          assert.ok(pages.has(link.pathname), link.pathname);
          if (link.hash) targets.add(link.pathname + link.hash);
        } else if (link.protocol === "mailto:")
          assert.equal(link.pathname, "support@snapestry.co.uk");
        else
          assert.ok(
            [
              "snapestry:///",
              "snapestry:///account",
              "https://ico.org.uk/make-a-complaint/",
            ].includes(href),
            href,
          );
      }
      for (const width of [320, 390, 768, 1024, 1366]) {
        await page.setViewportSize({ width, height: 820 });
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          path + " overflow at " + width,
        );
        if (
          process.env.PUBLIC_SCREENSHOTS &&
          (width === 390 || width === 1366)
        ) {
          await page.screenshot({
            path:
              ".local/site-" + (path.slice(1) || "home") + "-" + width + ".png",
            fullPage: path === "/",
          });
        }
      }
    }
    for (const target of targets) assert.ok(anchors.has(target), target);
    const request = await page
      .getByRole("link", { name: /Email a deletion request/ })
      .getAttribute("href");
    assert.equal(
      new URL(request).searchParams.get("subject"),
      "Delete my Snapestry account",
    );
    assert.match(new URL(request).searchParams.get("body"), /associated data/);
    await page.getByRole("link", { name: "Snapestry home" }).click();
    await page.getByRole("link", { name: "Joining as a guest?" }).click();
    assert.equal(page.url(), origin + "/support#guest");
    assert.deepEqual(invalid, []);
    console.log(
      "Four public pages, app and email links, navigation and five layout widths passed without JavaScript",
    );
  } finally {
    await page.close();
  }
}
