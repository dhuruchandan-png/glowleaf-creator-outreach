import fs from "node:fs";
import path from "node:path";
import { exec, q } from "../lib/db";

async function main() {
  await exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz default now())");
  const dir = path.join(process.cwd(), "migrations");
  for (const f of fs.readdirSync(dir).sort()) {
    if ((await q("select 1 from schema_migrations where name=$1", [f])).length) continue;
    await exec(fs.readFileSync(path.join(dir, f), "utf8"));
    await q("insert into schema_migrations(name) values ($1)", [f]);
    console.log("applied", f);
  }
  console.log("migrations up to date");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
