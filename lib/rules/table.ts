/** `order by` for a table from the address. Only the columns listed can be sorted on, so nothing typed in the address reaches the database. */
export function orderBy(sort: string, columns: Record<string, string>, usual: string): string {
  const down = sort.startsWith("-"), key = sort.replace(/^-/, "");
  return Object.hasOwn(columns, key) ? `${columns[key]} ${down ? "desc" : "asc"} nulls last, ${usual}` : usual;
}
/** The columns switched off: `hide=due,branch`, or one `hide` for each. Unknown names are dropped. */
export const hidden = (v: string | string[] | undefined, can: string[]): string[] => { const asked = (Array.isArray(v) ? v.join(",") : v ?? "").split(","); return can.filter((c) => asked.includes(c)); };
