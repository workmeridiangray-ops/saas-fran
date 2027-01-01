/** `order by` for a table from the address. Only the columns listed can be sorted on, so nothing typed in the address reaches the database. */
export function orderBy(sort: string, columns: Record<string, string>, usual: string): string {
  const down = sort.startsWith("-"), key = sort.replace(/^-/, "");
  return Object.hasOwn(columns, key) ? `${columns[key]} ${down ? "desc" : "asc"} nulls last, ${usual}` : usual;
}
/** The columns switched off: `hide=due,branch`, or one `hide` for each. Unknown names are dropped. */
export const hidden = (v: string | string[] | undefined, can: string[]): string[] => { const asked = (Array.isArray(v) ? v.join(",") : v ?? "").split(","); return can.filter((c) => asked.includes(c)); };
/** How many rows one page of a list shows. */
export const PAGE = 50;
/** The page asked for in the address. `sql` fetches one row too many, which is how `trim` knows there is another page. */
export function pageOf(v: string | undefined) { const n = /^[1-9]\d{0,4}$/.test(v ?? "") ? Number(v) : 1; return { n, sql: `limit ${PAGE + 1} offset ${(n - 1) * PAGE}` }; }
/** Drops the extra row and says whether there was one. */
export function trim(...lists: unknown[][]): boolean { let more = false; for (const l of lists) if (l.length > PAGE) { l.length = PAGE; more = true; } return more; }
