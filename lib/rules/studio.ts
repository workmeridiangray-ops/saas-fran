/** Custom fields and terminology (configuration studio). Pure: the database repeats these checks. */
export const ENTITIES = ["branches", "tasks", "tickets"] as const;
export type Entity = (typeof ENTITIES)[number];
export const KINDS = ["text", "number", "date", "select", "checkbox", "link"] as const;
export type Kind = (typeof KINDS)[number];
export interface FieldDef { key: string; label: string; kind: Kind; options: string[]; required: boolean; section?: string; show_if_key?: string | null; show_if_value?: string | null; link_type_id?: string | null; link_slug?: string | null; linkOptions?: { value: string; label: string }[] }
export const ENTITY_LABEL: Record<Entity | "records", string> = { branches: "Branches", tasks: "Tasks", tickets: "Tickets", records: "Records" };
export const KIND_LABEL: Record<Kind, string> = { text: "Text", number: "Number", date: "Date", select: "Choice from a list", checkbox: "Yes / no", link: "Link to another record" };

/** A stable key from a label: "Seating capacity" -> "seating_capacity". */
export function keyFromLabel(label: string): string {
  const k = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
  return /^[a-z]/.test(k) ? k : `f_${k}`.slice(0, 30);
}
export const inputName = (key: string) => `cf_${key}`;

export type CustomValues = Record<string, string | number | boolean>;
/** Does this field apply, given the other values on the form? Fields can depend on one list or yes/no field. */
export function isVisible(d: FieldDef, value: (key: string) => string): boolean { return !d.show_if_key || (value(d.show_if_key) || "false") === d.show_if_value; }
/** Read the custom values out of a submitted form and check them against the definitions. Empty optional fields are left out. */
export function parseCustom(defs: FieldDef[], get: (name: string) => string | null): { values: CustomValues; error?: string } {
  const values: CustomValues = {}; const kinds = new Map(defs.map((d) => [d.key, d.kind]));
  const current = (key: string) => { const v = (get(inputName(key)) ?? "").trim(); return kinds.get(key) === "checkbox" ? String(v === "on" || v === "true") : v; };
  for (const d of defs) {
    if (!isVisible(d, current)) continue;           // a field that doesn't apply is never required and never stored
    const raw = (get(inputName(d.key)) ?? "").trim();
    if (d.kind === "checkbox") { values[d.key] = raw === "on" || raw === "true"; continue; }
    if (raw === "") { if (d.required) return { values, error: `${d.label} is required.` }; continue; }
    if (d.kind === "number") { const n = Number(raw); if (!Number.isFinite(n)) return { values, error: `${d.label} must be a number.` }; values[d.key] = n; }
    else if (d.kind === "date") { if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) return { values, error: `${d.label} must be a date.` }; values[d.key] = raw; }
    else if (d.kind === "select") { if (!d.options.includes(raw)) return { values, error: `${d.label}: choose one of the listed options.` }; values[d.key] = raw; }
    else if (d.kind === "link") { if (!d.linkOptions?.some((o) => o.value === raw)) return { values, error: `${d.label}: choose one from the list.` }; values[d.key] = raw; }
    else { if (raw.length > 500) return { values, error: `${d.label} is too long (500 characters at most).` }; values[d.key] = raw; }
  }
  return { values };
}
/** Show a stored value as text. */
export function showValue(d: FieldDef, v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (d.kind === "checkbox") return v === true ? "Yes" : "No";
  if (d.kind === "link") return d.linkOptions?.find((o) => o.value === v)?.label ?? "A record you can't see";
  return String(v);
}
/** Fields grouped under their section headings, in order. Fields without a section come first. */
export function bySection(defs: FieldDef[]): { section: string; defs: FieldDef[] }[] {
  const out: { section: string; defs: FieldDef[] }[] = [];
  for (const d of defs) { const s = d.section ?? "", g = out.find((x) => x.section === s); if (g) g.defs.push(d); else out.push({ section: s, defs: [d] }); }
  return out.sort((a, b) => Number(a.section !== "") - Number(b.section !== ""));
}
export function parseOptions(text: string): string[] {
  return [...new Set(text.split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
}
/** What an automatic action does, for lists and history. */
export const ACTION_LABEL: Record<string, string> = { notify_role: "Tell everyone with a role", notify_creator: "Tell the person who created it", create_task: "Create a task", set_field: "Fill in a field" };
