import fs from "node:fs";
import { demo } from "../src/demo.ts";
import { seed } from "../src/domain.ts";
export async function mount(browser) {
  const context = await browser.newContext({ acceptDownloads: true });
  let db = seed(),
    version = 1;
  await context.route("**/*", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === "/api") {
      const { actor, action, token } = req.postDataJSON();
      try {
        const reply = demo(db, version, req.postDataJSON());
        db = reply.db;
        version = reply.result.version;
        await route.fulfill({ json: reply.result });
      } catch (err) {
        await route.fulfill({ json: { error: err.message } });
      }
      return;
    }
    const file = "dist" + path;
    await route.fulfill({
      path:
        fs.existsSync(file) && fs.statSync(file).isFile()
          ? file
          : "dist/index.html",
    });
  });
  return context;
}
