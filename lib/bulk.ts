import { asUser, friendly } from "@/lib/db";
import { UserError } from "@/lib/flash";

export const idsOf = (v: string | string[] | undefined) => [...new Set((Array.isArray(v) ? v : v ? [v] : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100);
/** Only back to the list it came from, never to another site. */
export const safeBack = (v: string | undefined, list: string) => (v && (v === list || v.startsWith(`${list}?`)) ? v : list);
/** Changes each one on its own, so one that's refused doesn't undo the others. Returns what was refused and why.
 * The caller sends one notice for all of them, so the database is told not to send one each. */
export async function eachOne(user: string, ids: string[], sql: string, p: unknown[], refused: string): Promise<{ done: number; left: { id: string; why: string }[] }> {
  let done = 0; const left: { id: string; why: string }[] = [];
  for (const id of ids) { try { const n = await asUser(user, async (db) => { await db.q("select set_config('app.bulk', '1', true)"); return db.q(sql, [id, ...p]); }); if (n.length) done++; else left.push({ id, why: refused }); } catch (e) { left.push({ id, why: e instanceof UserError ? e.message : friendly(e) }); } }
  return { done, left };
}
export function bulkResult(list: string, back: string, r: { done: number; left: { id: string; why: string }[] }, one: "task" | "ticket") {
  if (r.left.length === 0) return `${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(r.done === 1 ? `1 ${one} changed.` : `${r.done} ${one}s changed.`)}`;
  const u = new URLSearchParams({ back, done: String(r.done), why: [...new Set(r.left.map((x) => x.why))].slice(0, 3).join("\n") }); for (const x of r.left) u.append("id", x.id); return `${list}/bulk?${u}`;
}
