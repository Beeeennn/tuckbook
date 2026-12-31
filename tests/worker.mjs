import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

// Check a running local Worker without following redirects or executing the app.
const port = Number(process.argv[2] ?? 5173);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const base = "http://127.0.0.1:" + port;
const invite = "/e/" + crypto.randomUUID();

async function checkRoute(path, file) {
  const response = await fetch(base + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, file ? 200 : 404, path);
  if (file) {
    const expected = await readFile("dist-production/" + file);
    const actual = Buffer.from(await response.arrayBuffer());
    assert.ok(actual.equals(expected), path + " must serve " + file);
  }
}

await checkRoute("/", "index.html");
for (const name of ["privacy", "support", "delete-account", "admin"]) {
  await checkRoute("/" + name, name + ".html");
  await checkRoute("/" + name + "/", name + ".html");
}
for (const suffix of ["", "/", "?viewer=1"]) {
  await checkRoute(invite + suffix, "guest.html");
}
for (const name of await readdir("dist-production/assets")) {
  await checkRoute("/assets/" + name, "assets/" + name);
}
for (const path of [
  "/unknown",
  "/e/",
  invite + "/other",
  "/src/main.tsx",
  "/Snapestry.html",
]) {
  await checkRoute(path);
}
console.log("Worker routes, invitations, asset contents and 404s passed");
