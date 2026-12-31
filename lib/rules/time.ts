/** Time and pay helpers. Pure; the database does the arithmetic that people are paid from. */
export const hm = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
export const decimalHours = (min: number) => (Math.round((min / 60) * 100) / 100).toFixed(2);
/** The Monday of the week holding a YYYY-MM-DD date. */
export function monday(day: string): string { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
export const addDays = (day: string, n: number) => new Date(new Date(day + "T00:00:00Z").getTime() + n * 864e5).toISOString().slice(0, 10);
/** Last calendar month as [first, last], the usual period to pay. */
export function lastMonth(today: string): [string, string] { const [y, m] = today.split("-").map(Number) as [number, number]; const f = (d: Date) => d.toISOString().slice(0, 10); return [f(new Date(Date.UTC(y, m - 2, 1))), f(new Date(Date.UTC(y, m - 1, 0)))]; }
export interface Punch { branch: string; staff: string; at: string; direction: "in" | "out" | "toggle"; id: string }
/** Reads what a terminal sent. Only these five fields are ever looked at, so nothing else (a template, a photo) can be stored. */
export function readPunches(body: unknown): { punches: Punch[]; error?: string } {
  const list = (body as { punches?: unknown } | null)?.punches; if (!Array.isArray(list) || list.length === 0) return { punches: [], error: "Send { punches: [...] } with at least one punch." }; if (list.length > 200) return { punches: [], error: "Send at most 200 punches at a time." };
  const out: Punch[] = [];
  for (const [i, raw] of list.entries()) {
    const p = (raw ?? {}) as Record<string, unknown>, s = (k: string, n: number) => (typeof p[k] === "string" && (p[k] as string).trim() && (p[k] as string).length <= n ? (p[k] as string).trim() : null), at = s("at", 40), dir = p.direction ?? "toggle";
    const branch = s("branch", 40), staff = s("staff", 20), id = s("id", 100); if (!branch || !staff || !id) return { punches: [], error: `Punch ${i + 1}: branch, staff and id are needed.` };
    if (!at || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(at) || Number.isNaN(Date.parse(at))) return { punches: [], error: `Punch ${i + 1}: at must be a time with its zone, like 2026-03-01T09:00:00Z.` };
    if (dir !== "in" && dir !== "out" && dir !== "toggle") return { punches: [], error: `Punch ${i + 1}: direction must be in, out or toggle.` };
    out.push({ branch, staff, at, direction: dir, id });
  }
  return { punches: out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) };
}
