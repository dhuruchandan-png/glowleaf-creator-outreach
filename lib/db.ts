import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";
import fs from "node:fs";
import path from "node:path";

type Result = { rows: any[]; count: number };
type Runner = { query(sql: string, params?: any[]): Promise<Result>; exec(sql: string): Promise<void> };

let runner: Promise<Runner> | null = null;

async function make(): Promise<Runner> {
  const url = process.env.DATABASE_URL;
  if (url) {
    neonConfig.webSocketConstructor = ws;
    const pool = new Pool({ connectionString: url });
    return {
      async query(sql, params) {
        const r = await pool.query(sql, params);
        return { rows: r.rows, count: r.rowCount ?? 0 };
      },
      async exec(sql) {
        await pool.query(sql);
      },
    };
  }
  // shortcut: local/test fallback only; production must set DATABASE_URL (Neon).
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR === "memory" ? undefined : process.env.PGLITE_DIR ?? ".pglite";
  const db = dir ? new PGlite(dir) : new PGlite();
  await db.waitReady;
  const mdir = path.join(process.cwd(), "migrations");
  for (const f of fs.readdirSync(mdir).sort()) await db.exec(fs.readFileSync(path.join(mdir, f), "utf8"));
  return {
    async query(sql, params) {
      const r = await db.query(sql, params);
      return { rows: r.rows as any[], count: r.affectedRows ?? r.rows.length };
    },
    async exec(sql) {
      await db.exec(sql);
    },
  };
}

function get() {
  return (runner ??= make());
}

export async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return (await (await get()).query(sql, params)).rows as T[];
}
export async function run(sql: string, params: any[] = []): Promise<number> {
  return (await (await get()).query(sql, params)).count;
}
export async function exec(sql: string) {
  await (await get()).exec(sql);
}
export const pgArray = (items: string[]) => "{" + items.map((i) => '"' + i.replace(/(["\\])/g, "\\$1") + '"').join(",") + "}";
export const dbKind = () => (process.env.DATABASE_URL ? "neon" : "pglite");
