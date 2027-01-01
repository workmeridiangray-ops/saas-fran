import { parseMinor } from "@/lib/rules/money";

/** Spreadsheet import: text in, checked rows out. Nothing is written until every row is right, so a file can't half-import. */
export const MAX_ROWS = 1000;
/** Each person gets an email, so a file of people is shorter. */
export const MAX_PEOPLE = 100;
export type ImportKind = "branches" | "people" | "suppliers" | "items" | "counts" | "sales" | "daily";
interface Column { key: string; label: string; required?: boolean; also: string[] }
export const IMPORTS: Record<ImportKind, { label: string; columns: Column[]; example: string[] }> = {
  branches: { label: "Branches", example: ["Harbour", "HB1", "12 Quay Street", "555 0100", "America/New_York", "40.70", "-74.01"], columns: [
    { key: "name", label: "Name", required: true, also: ["branch", "branch name", "nombre", "sucursal"] }, { key: "code", label: "Code", required: true, also: ["branch code", "código", "codigo"] },
    { key: "address", label: "Address", also: ["street", "dirección", "direccion"] }, { key: "phone", label: "Phone", also: ["telephone", "teléfono", "telefono"] }, { key: "timezone", label: "Time zone", also: ["timezone", "zona horaria"] },
    { key: "latitude", label: "Latitude", also: ["lat", "latitud"] }, { key: "longitude", label: "Longitude", also: ["lng", "lon", "longitud"] }] },
  people: { label: "People", example: ["sam@example.com", "Employee", "HB1 ST1"], columns: [
    { key: "email", label: "Email", required: true, also: ["e-mail", "correo", "correo electrónico"] }, { key: "role", label: "Role", required: true, also: ["rol", "puesto"] }, { key: "branches", label: "Branch codes", also: ["branches", "branch", "branch code", "códigos de sucursal", "sucursales", "sucursal"] }] },
  suppliers: { label: "Suppliers", example: ["Fresh Foods", "orders@example.com"], columns: [
    { key: "name", label: "Name", required: true, also: ["supplier", "supplier name", "nombre", "proveedor"] }, { key: "email", label: "Email", also: ["contact email", "e-mail", "correo", "correo electrónico"] }] },
  items: { label: "Catalogue items", example: ["Fresh Foods", "MLK-1", "Milk 1 l", "carton", "1.20", "5"], columns: [
    { key: "supplier", label: "Supplier", required: true, also: ["supplier name", "proveedor"] }, { key: "sku", label: "Item code", required: true, also: ["sku", "code", "código", "codigo"] }, { key: "name", label: "Name", required: true, also: ["item", "item name", "nombre", "artículo", "articulo"] },
    { key: "unit", label: "Unit", also: ["unidad"] }, { key: "price", label: "Price", required: true, also: ["unit price", "precio"] }, { key: "tax", label: "Tax %", also: ["tax", "vat", "iva", "impuesto", "impuesto %"] }] },
  counts: { label: "Stock counts", example: ["HB1", "MLK-1", "24"], columns: [
    { key: "branch", label: "Branch code", required: true, also: ["branch", "código de sucursal", "sucursal"] }, { key: "sku", label: "Item code", required: true, also: ["sku", "item", "code", "código", "codigo", "artículo", "articulo"] }, { key: "counted", label: "Counted", required: true, also: ["quantity", "qty", "count", "cantidad", "recuento", "contado"] }] },
  sales: { label: "Past sales", example: ["HB1", "2026-05", "48250.00", "1200.00", ""], columns: [
    { key: "branch", label: "Branch code", required: true, also: ["branch", "código de sucursal", "sucursal"] }, { key: "month", label: "Month", required: true, also: ["period", "mes", "periodo"] }, { key: "gross", label: "Gross sales", required: true, also: ["sales", "gross", "ventas", "ventas brutas"] },
    { key: "exclusions", label: "Exclusions", also: ["excluded", "exclusiones"] }, { key: "note", label: "Note", also: ["notes", "nota", "notas"] }] },
  daily: { label: "Daily sales", example: ["HB1", "2026-05-14", "1820.50", "20.00", "600.50", "1200.00", "0", "0", ""], columns: [
    { key: "branch", label: "Branch code", required: true, also: ["branch", "store", "código de sucursal", "sucursal", "tienda"] }, { key: "day", label: "Day", required: true, also: ["date", "día", "dia", "fecha"] }, { key: "gross", label: "Sales", required: true, also: ["gross", "gross sales", "total", "ventas"] }, { key: "refunds", label: "Refunds", also: ["returns", "reembolsos", "devoluciones"] },
    { key: "cash", label: "Cash", also: ["cash counted", "efectivo"] }, { key: "card", label: "Card", also: ["cards", "card total", "tarjeta"] }, { key: "other", label: "Other", also: ["other money", "otros", "otro"] }, { key: "paid_out", label: "Paid out", also: ["paid out of the till", "pagos de caja", "pagado de la caja", "salidas"] }, { key: "note", label: "Note", also: ["notes", "nota", "notas"] }] },
};

/** Commas, semicolons or tabs; quoted values may hold any of them, line breaks and doubled quotes. */
export function parseTable(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), head = (s.split("\n")[0] ?? "").replace(/"[^"]*"/g, "");
  const sep = [",", ";", "\t"].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]!;
    if (quoted) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else cell += c; }
  row.push(cell.trim()); rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ""));
}

export type Row = Record<string, string>;
export interface Problem { line: number; text: string }
export interface Existing { /** lower-case keys already in the company */ keys: Set<string>; /** lower-case supplier name to id, for items */ suppliers?: Map<string, string>; /** lower-case branch code, item code or role name to id */ branches?: Map<string, string>; items?: Map<string, string>; roles?: Map<string, string>; /** This month, as 2026-05 */ month?: string; /** Today, as 2026-05-14 */ today?: string; /** How far the money may be from the till without a note */ tolerance?: number }
export interface Checked { rows: Row[]; skipped: number; problems: Problem[]; unknown: string[] }
export const keyOf = (kind: ImportKind, r: Row) => ({ branches: r.code, people: r.email, suppliers: r.name, items: r.sku, counts: `${r.branch} ${r.sku}`, sales: `${r.branch} ${r.month}`, daily: `${r.branch} ${r.day}` }[kind]!).toLowerCase();

/** What to call a row in the preview. */
export const nameOf = (kind: ImportKind, r: Row) => (kind === "people" ? [r.email, r.role] : kind === "counts" ? [r.branch, r.sku, r.counted] : kind === "sales" ? [r.branch, r.month] : kind === "daily" ? [r.branch, r.day] : [r.code ?? r.sku, r.name]).filter(Boolean).join(" · ");
/** 2026-05, 2026-05-01 or 05/2026 */
const monthOf = (v: string) => { const a = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/.exec(v), b = /^(\d{1,2})\/(\d{4})$/.exec(v), y = a?.[1] ?? b?.[2], m = Number(a?.[2] ?? b?.[1]); return y && m >= 1 && m <= 12 ? `${y}-${String(m).padStart(2, "0")}` : null; };
/** 2026-05-14 only: 05/06/2026 means two different days in two countries. */
const dayOf = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export const codesOf = (v: string) => [...new Set(v.toLowerCase().split(/[\s,;|/]+/).filter(Boolean))];

const zone = (z: string) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } };
export function checkImport(kind: ImportKind, text: string, have: Existing): Checked {
  const table = parseTable(text), { columns } = IMPORTS[kind], out: Checked = { rows: [], skipped: 0, problems: [], unknown: [] }, bad = (line: number, t: string) => out.problems.push({ line, text: t });
  if (table.length < 2) { bad(1, "Add a row of column names and at least one row under it."); return out; }
  const most = kind === "people" ? MAX_PEOPLE : MAX_ROWS; if (table.length - 1 > most) { bad(1, `Import at most ${most} rows at a time.`); return out; }
  const at = table[0]!.map((h) => columns.find((c) => c.label.toLowerCase() === h.toLowerCase() || c.key === h.toLowerCase() || c.also.includes(h.toLowerCase()))?.key);
  out.unknown = table[0]!.filter((h, i) => h !== "" && !at[i]);
  for (const c of columns) { if (c.required && !at.includes(c.key)) bad(1, `There is no “${c.label}” column.`); if (at.filter((k) => k === c.key).length > 1) bad(1, `There are two “${c.label}” columns.`); }
  if (out.problems.length) return out;
  const seen = new Map<string, number>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2, r: Row = {}; columns.forEach((c) => { const k = at.indexOf(c.key); r[c.key] = k < 0 ? "" : cells[k] ?? ""; }); const before = out.problems.length;
    for (const c of columns) if (c.required && !r[c.key]) bad(line, `“${c.label}” is empty.`);
    if (r.name && r.name.length < 2) bad(line, "The name is too short."); if (Object.values(r).some((v) => v.length > 300)) bad(line, "A value is longer than 300 characters.");
    if (kind === "branches") { r.code = r.code!.toUpperCase(); if (r.code && !/^[A-Z0-9-]{2,12}$/.test(r.code)) bad(line, "Use 2 to 12 letters, numbers or dashes for the code."); if (r.timezone && !zone(r.timezone)) bad(line, `“${r.timezone}” isn't a time zone. Use one like America/New_York.`);
      const at = (v: string, max: number) => v === "" || (/^-?\d{1,3}(\.\d+)?$/.test(v) && Math.abs(Number(v)) <= max); if (!at(r.latitude!, 90) || !at(r.longitude!, 180) || (r.latitude === "") !== (r.longitude === "")) bad(line, "Give both latitude and longitude as numbers, such as 40.70 and -74.01, or neither."); }
    if (r.branch && (kind === "counts" || kind === "sales" || kind === "daily") && !have.branches?.has(r.branch.toLowerCase())) bad(line, `There is no branch with the code “${r.branch}”.`);
    if (kind === "people") { r.email = r.email!.toLowerCase(); if (r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) bad(line, `“${r.email}” isn't an email address.`); if (r.role && !have.roles?.has(r.role.toLowerCase())) bad(line, `There is no role called “${r.role}”.`);
      for (const c of codesOf(r.branches!)) if (!have.branches?.has(c)) bad(line, `There is no branch with the code “${c.toUpperCase()}”.`); }
    if (kind === "counts") { if (r.sku && !have.items?.has(r.sku.toLowerCase())) bad(line, `There is no item with the code “${r.sku}”.`); if (r.counted && !/^\d{1,9}([.,]\d{1,3})?$/.test(r.counted)) bad(line, `“${r.counted}” isn't a quantity. Use a number like 24 or 2.5.`); else r.counted = r.counted!.replace(",", "."); }
    if (kind === "sales") {
      const m = r.month ? monthOf(r.month) : ""; if (m === null) bad(line, `“${r.month}” isn't a month. Use one like 2026-05.`); else if (m && have.month && m > have.month) bad(line, "That month hasn't started yet."); else r.month = m;
      for (const k of ["gross", "exclusions"] as const) { const v = parseMinor(r[k] || "0"); if (!v.ok || v.value < 0) bad(line, `“${r[k]}” isn't an amount. Use one like 1250.00.`); else r[k] = String(v.value); }
      if (out.problems.length === before && Number(r.exclusions) > Number(r.gross)) bad(line, "The exclusions are more than the sales.");
    }
    if (kind === "daily") {
      if (r.day && !dayOf(r.day)) bad(line, `“${r.day}” isn't a day. Use one like 2026-05-14.`); else if (have.today && r.day! > have.today) bad(line, "That day hasn't started yet.");
      for (const k of ["gross", "refunds", "cash", "card", "other", "paid_out"] as const) { const v = parseMinor(r[k] || "0"); if (!v.ok || v.value < 0) bad(line, `“${r[k]}” isn't an amount. Use one like 1250.00.`); else r[k] = String(v.value); }
      if (out.problems.length === before) { const n = (k: string) => Number(r[k]); if (n("refunds") > n("gross")) bad(line, "The refunds are more than the sales."); else if (Math.abs(n("cash") + n("card") + n("other") + n("paid_out") - n("gross") + n("refunds")) > (have.tolerance ?? 0) && r.note!.length < 3) bad(line, "The money doesn't match the till. Say why in the note."); }
    }
    if (kind === "suppliers" && r.email && !/^\S+@\S+\.\S+$/.test(r.email)) bad(line, `“${r.email}” isn't an email address.`);
    if (kind === "items") {
      if (r.supplier && !have.suppliers?.has(r.supplier.toLowerCase())) bad(line, `There is no supplier called “${r.supplier}”. Import suppliers first.`);
      const p = parseMinor(r.price || "0"); if (!p.ok || p.value < 0) bad(line, `“${r.price}” isn't a price. Use one like 1250.00.`); else r.price = String(p.value);
      const t = (r.tax || "0").replace("%", "").trim(); if (!/^\d{1,3}(\.\d{1,2})?$/.test(t) || Number(t) > 100) bad(line, "Tax must be between 0 and 100%."); else r.tax = String(Math.round(Number(t) * 100));
    }
    if (out.problems.length > before) return;
    const k = keyOf(kind, r), first = seen.get(k); if (first) { bad(line, `The same as line ${first}.`); return; } seen.set(k, line);
    if (have.keys.has(k)) out.skipped++; else out.rows.push(r);
  });
  return out;
}
