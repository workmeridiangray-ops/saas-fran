"use server";
import { asUser, friendly, type Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { loadLocale, trMessage } from "@/lib/t";
import { checkImport, type Checked, type Existing, type ImportKind } from "@/lib/rules/import";

export interface ImportState { error?: string; done?: { added: number; skipped: number }; checked?: { ready: number; skipped: number; unknown: string[]; problems: { line: number; text: string }[]; more: number; sample: string[] } }

/** Older spreadsheets save in the Windows alphabet; reading those as UTF-8 would spoil every accent. */
const decode = (b: ArrayBuffer) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } };
async function existing(db: Db, kind: ImportKind, company: string): Promise<Existing> {
  const names = async (sql: string) => new Set((await db.q<{ k: string }>(sql, [company])).map((r) => r.k));
  if (kind === "branches") return { keys: await names("select lower(code) k from branches where company_id = $1") };
  if (kind === "suppliers") return { keys: await names("select lower(name) k from suppliers where company_id = $1") };
  return { keys: await names("select lower(sku) k from catalog_items where company_id = $1"), suppliers: new Map((await db.q<{ id: string; k: string }>("select id, lower(name) k from suppliers where company_id = $1 and status = 'approved'", [company])).map((r) => [r.k, r.id])) };
}
async function write(db: Db, kind: ImportKind, company: string, zone: string, c: Checked, have: Existing) {
  for (const r of c.rows) {
    if (kind === "branches") await db.q("insert into branches(company_id, name, code, ownership, timezone, status, address) values ($1,$2,$3,'company',$4,'active',$5)", [company, r.name, r.code, r.timezone || zone, JSON.stringify({ line1: r.address, phone: r.phone })]);
    else if (kind === "suppliers") await db.q("insert into suppliers(company_id, name, contact_email) values ($1,$2,$3)", [company, r.name, r.email || null]);
    else await db.q("insert into catalog_items(company_id, supplier_id, sku, name, unit, unit_price_minor, tax_bp) values ($1,$2,$3,$4,$5,$6,$7)", [company, have.suppliers!.get(r.supplier!.toLowerCase()), r.sku, r.name, r.unit || "each", r.price, r.tax]);
  }
}
/** Check first, then import. The import checks again, and either every row is added or none is. */
export async function importRows(_: ImportState, f: FormData): Promise<ImportState> {
  await loadLocale();
  const ctx = await requireCtx(), kind = String(f.get("kind")) as ImportKind, no = (m: string) => ({ error: trMessage(m) });
  if (!["branches", "suppliers", "items"].includes(kind)) return no("Choose what to import.");
  if (!ctx.has("create", kind === "branches" ? "branches" : "purchasing") || (kind !== "branches" && !ctx.modules.includes("purchasing"))) return no("You don't have permission to do that here.");
  const file = f.get("file"), typed = String(f.get("text") ?? ""); let text = typed;
  if (file instanceof File && file.size > 0) { if (file.size > 2_000_000) return no("That file is too large. Import at most 1000 rows at a time.");
    const bytes = await file.arrayBuffer(); if (new Uint8Array(bytes.slice(0, 2)).join() === "80,75") return no("That's an Excel workbook. In Excel choose Save as, then CSV, and import that file."); text = decode(bytes); }
  if (!text.trim()) return no("Choose a file or paste your rows.");
  try {
    return await asUser(ctx.user.id, async (db) => {
      const have = await existing(db, kind, ctx.companyId), c = checkImport(kind, text, have);
      if (f.get("go") !== "import" || c.problems.length) return { checked: { ready: c.rows.length, skipped: c.skipped, unknown: c.unknown.slice(0, 20), problems: c.problems.slice(0, 50).map((p) => ({ line: p.line, text: trMessage(p.text) })), more: Math.max(0, c.problems.length - 50), sample: c.rows.slice(0, 5).map((r) => [r.code ?? r.sku, r.name].filter(Boolean).join(" · ")) } };
      await write(db, kind, ctx.companyId, ctx.company.timezone, c, have); return { done: { added: c.rows.length, skipped: c.skipped } };
    });
  } catch (e) { return no(friendly(e)); }
}
