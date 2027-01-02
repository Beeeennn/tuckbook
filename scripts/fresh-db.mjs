// Build a disposable, unlinked Supabase workspace. Never alter the linked
// directory, copy its secrets or run a database command from this script.
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// SHA-256 over sorted original filenames + LF + SQL (LF line endings) from
// c02541152d938f9305fae01ced481f04bad28008:supabase/migrations, 001–010.
// Verify byte equivalence even on a shallow clone.
const expected =
  "fff5241a52f289e7d5de7ca99b1004b3f2589f2d4ccef075903634464cb77c06";
function historical(text) {
  return text
    .replaceAll("snapestry", "tuckbook")
    .replaceAll("Snapestry", "Tuckbook");
}

export function freshDatabase() {
  const hash = createHash("sha256");
  const files = readdirSync("supabase/migrations")
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => {
      const sql = readFileSync("supabase/migrations/" + name, "utf8");
      if (name >= "20261229001100") return [name, sql];
      const original = historical(sql.replaceAll("\r\n", "\n"));
      hash.update(historical(name) + "\n").update(original);
      return [historical(name), original];
    });
  if (hash.digest("hex") !== expected)
    throw Error(
      "Historical migrations differ from the verified 001–010 baseline. Review before rebuilding.",
    );

  mkdirSync(".local", { recursive: true });
  const root = mkdtempSync(".local/fresh-");
  const dir = root + "/supabase";
  mkdirSync(dir + "/migrations", { recursive: true });
  writeFileSync(
    dir + "/config.jsonc",
    JSON.stringify({ project_id: "snapestry-" + root.slice(7) }),
  );
  for (const [name, sql] of files)
    writeFileSync(dir + "/migrations/" + name, sql, { flag: "wx" });
  return root;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  console.log("Fresh database workspace", freshDatabase());
