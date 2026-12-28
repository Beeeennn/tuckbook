import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { demo } from "./src/demo.ts";
import { seed, sweep } from "./src/domain.ts";
const file = ".local/demo.json";
fs.mkdirSync(".local", { recursive: true });
let db = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, "utf8"))
  : seed();
let revision = Date.now();
function save(next) {
  fs.writeFileSync(file + ".tmp", JSON.stringify(next));
  fs.renameSync(file + ".tmp", file);
  db = next;
  revision++;
}
sweep(db);
save(db);
const attempts = new Map();
const port = Number(process.env.PORT || 4173);
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const json = (data, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api") {
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json" ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host)
      )
        return json({ error: "Local requests only" }, 403);
      let body = "";
      for await (const chunk of req.setEncoding("utf8")) {
        body += chunk;
        if (body.length > 8e6) throw Error("Photo too large");
      }
      const { actor, token, action, version } = JSON.parse(body);

      if (["guest", "join"].includes(action?.type)) {
        const ip = req.socket.remoteAddress,
          tries = (attempts.get(ip) || []).filter(
            (t) => t > Date.now() - 60000,
          );
        if (tries.length >= 12) throw Error("Please try again in a minute.");
        attempts.set(ip, [...tries, Date.now()]);
      }
      const { db: next, result } = demo(db, revision, {
        actor,
        token,
        action,
        version,
      });
      if (action) save(next);
      return json(result);
    }
    const root = path.resolve("dist");
    const target = path.resolve(root, "." + decodeURIComponent(url.pathname));
    if (!target.startsWith(root + path.sep) && target !== root)
      throw Error("Invalid path");
    const asset =
      fs.existsSync(target) && fs.statSync(target).isFile()
        ? target
        : path.join(root, "index.html");
    const mime = {
      ".js": "text/javascript",
      ".css": "text/css",
      ".jpg": "image/jpeg",
      ".png": "image/png",
      ".svg": "image/svg+xml",
      ".html": "text/html; charset=utf-8",
    };
    res.writeHead(200, {
      "Content-Type": mime[path.extname(asset)] || "application/octet-stream",
    });
    res.end(fs.readFileSync(asset));
  } catch (err) {
    if (!res.headersSent) json({ error: err.message }, 400);
    else res.end();
  }
}).listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("Snapestry demo http://127.0.0.1:" + port),
);
setInterval(() => {
  const before = JSON.stringify(db.events.map((e) => e.id)) + db.warned.length;
  sweep(db);
  if (before !== JSON.stringify(db.events.map((e) => e.id)) + db.warned.length)
    save(db);
}, 60000);
