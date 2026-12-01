import { q } from "./db";

export async function setState(key: string, value: unknown = {}) {
  await q("insert into system_state(key,value,updated_at) values ($1,$2,now()) on conflict (key) do update set value=$2, updated_at=now()", [key, JSON.stringify(value)]);
}
export async function getState(key: string): Promise<{ value: unknown; updated_at: Date } | null> {
  return (await q<{ value: unknown; updated_at: Date }>("select value, updated_at from system_state where key=$1", [key]))[0] ?? null;
}
