// Disposable Postgres only. Reproduce the linked project's pre-rebrand baseline
// without rewriting applied migrations or connecting to a Supabase project.
import { execFileSync } from "node:child_process";
import { freshDatabase } from "./fresh-db.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const db = new PGlite({ extensions: { pgcrypto } });
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const baseline = "c02541152d938f9305fae01ced481f04bad28008:supabase/migrations";
let step = "initialising simulated Auth";
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema extensions;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth, extensions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to service_role;
  `);
  const fresh = process.argv.includes("--fresh");
  const dir = fresh
    ? freshDatabase() + "/supabase/migrations"
    : "supabase/migrations";
  if (!fresh) {
    step = "reading historical migrations (requires full Git history)";
    const files = git("ls-tree", "--full-tree", "--name-only", baseline)
      .trim()
      .split(/\r?\n/)
      .filter((name) => name.endsWith(".sql"));
    if (files.length !== 10) throw Error("Expected the ten baseline files");
    for (const name of files) {
      step = name;
      await db.exec(git("show", baseline + "/" + name));
    }
  }
  for (const name of readdirSync(dir).sort()) {
    if ((!fresh && name < "20261229001100") || !name.endsWith(".sql")) continue;
    step = name;
    await db.exec(readFileSync(dir + "/" + name, "utf8"));
    console.log("Applied", name);
  }
  for (const name of readdirSync("supabase/tests").sort()) {
    if (!name.endsWith(".sql")) continue;
    step = name;
    await db.exec(readFileSync("supabase/tests/" + name, "utf8"));
    console.log("Passed", name);
  }
} catch (error) {
  console.error(step, error.message, error.detail, error.where?.slice(-400));
  process.exitCode = 1;
} finally {
  await db.close();
}
