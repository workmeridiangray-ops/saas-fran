"use server";
import { asUser, friendly, type Db } from "@/lib/db";
import { NEEDS } from "@/lib/import-access";
import { sendInvitation } from "@/lib/invitations";
import { todayIn } from "@/lib/format";
import { requireCtx } from "@/lib/ctx";
import { loadLocale, trIn, trMessage } from "@/lib/t";
import { checkImport, codesOf, nameOf, type Checked, type Existing, type ImportKind } from "@/lib/rules/import";

export interface ImportState { error?: string; done?: { added: number; skipped: number }; checked?: { ready: number; skipped: number; unknown: string[]; problems: { line: number; text: string }[]; more: number; sample: string[] } }

/** Older spreadsheets save in the Windows alphabet; reading those as UTF-8 would spoil every accent. */
const decode = (b: ArrayBuffer) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } };
async function existing(db: Db, kind: ImportKind, company: string, zone: string): Promise<Existing> {
  const names = async (sql: string) => new Set((await db.q<{ k: string }>(sql, [company])).map((r) => r.k));
  if (kind === "branches") return { keys: await names("select lower(code) k from branches where company_id = $1") };
  if (kind === "suppliers") return { keys: await names("select lower(name) k from suppliers where company_id = $1") };
  const ids = async (sql: string) => new Map((await db.q<{ id: string; k: string }>(sql, [company])).map((r) => [r.k, r.id])), branches = () => ids("select id, lower(code) k from branches where company_id = $1 and status <> 'closed'");
  if (kind === "counts") return { keys: new Set(), branches: await branches(), items: await ids("select id, lower(sku) k from catalog_items where company_id = $1") };
  if (kind === "sales") return { keys: await names("select lower(b.code) || ' ' || to_char(s.period, 'YYYY-MM') k from sales_reports s join branches b on b.id = s.branch_id where s.company_id = $1"), branches: await branches(), month: todayIn(zone).slice(0, 7) };
  if (kind === "daily") return { keys: await names("select lower(b.code) || ' ' || s.day k from daily_sales s join branches b on b.id = s.branch_id where s.company_id = $1"), branches: await branches(), today: todayIn(zone), tolerance: Number((await db.one<{ t: string }>("select till_tolerance_minor t from companies where id = $1", [company]))!.t) };
  if (kind === "people") {
    const roles = new Map<string, string>(); for (const r of await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 order by name", [company])) for (const n of [trIn("es", r.name), r.name]) roles.set(n.toLowerCase(), r.id);
    return { keys: await names("select lower(p.email) k from memberships m join profiles p on p.id = m.user_id where m.company_id = $1 union select lower(email) from invitations where company_id = $1 and status = 'pending' and expires_at > now()"), branches: await branches(), roles };
  }
  return { keys: await names("select lower(sku) k from catalog_items where company_id = $1"), suppliers: new Map((await db.q<{ id: string; k: string }>("select id, lower(name) k from suppliers where company_id = $1 and status = 'approved'", [company])).map((r) => [r.k, r.id])) };
}
/** People are invited, not added: each gets an email and joins when they accept. Returns the invitations still to be emailed. */
async function invite(db: Db, company: string, user: string, c: Checked, have: Existing) {
  const plan = await db.one<{ max_users: number | null }>("select max_users from app.current_plan($1)", [company]), u = (await db.one<{ users: number; pending_invites: number }>("select users, pending_invites from public.company_usage($1)", [company]))!;
  if (plan?.max_users != null && u.users + u.pending_invites + c.rows.length > plan.max_users) throw Object.assign(new Error(`Your plan includes ${plan.max_users} users, and ${u.users + u.pending_invites} are taken.`), { code: "P0001" });
  await db.q("update invitations set status = 'expired' where company_id = $1 and status = 'pending' and expires_at < now()", [company]); const out: { id: string; email: string }[] = [];
  for (const r of c.rows) out.push({ email: r.email!, id: (await db.one<{ id: string }>("insert into invitations(company_id, email, role_id, branch_ids, invited_by) values ($1,$2,$3,$4,$5) returning id", [company, r.email, have.roles!.get(r.role!.toLowerCase()), codesOf(r.branches!).map((x) => have.branches!.get(x)), user]))!.id });
  return out;
}
async function write(db: Db, kind: ImportKind, company: string, zone: string, user: string, c: Checked, have: Existing) {
  for (const r of c.rows) {
    if (kind === "branches") await db.q("insert into branches(company_id, name, code, ownership, timezone, status, address, latitude, longitude) values ($1,$2,$3,'company',$4,'active',$5,$6,$7)", [company, r.name, r.code, r.timezone || zone, JSON.stringify({ line1: r.address, phone: r.phone }), r.latitude || null, r.longitude || null]);
    else if (kind === "suppliers") await db.q("insert into suppliers(company_id, name, contact_email) values ($1,$2,$3)", [company, r.name, r.email || null]);
    else if (kind === "counts") await db.q("select public.record_count($1, $2, $3, 'Imported count')", [have.branches!.get(r.branch!.toLowerCase()), have.items!.get(r.sku!.toLowerCase()), r.counted]);
    else if (kind === "sales") await db.q("insert into sales_reports(company_id, branch_id, period, gross_minor, exclusions_minor, note, submitted_by) values ($1,$2,$3,$4,$5,$6,$7)", [company, have.branches!.get(r.branch!.toLowerCase()), `${r.month}-01`, r.gross, r.exclusions, r.note, user]);
    else if (kind === "daily") await db.q("select public.submit_day($1,$2,$3,$4,$5,$6,$7,$8,$9)", [have.branches!.get(r.branch!.toLowerCase()), r.day, r.gross, r.refunds, r.cash, r.card, r.other, r.paid_out, r.note]);
    else await db.q("insert into catalog_items(company_id, supplier_id, sku, name, unit, unit_price_minor, tax_bp) values ($1,$2,$3,$4,$5,$6,$7)", [company, have.suppliers!.get(r.supplier!.toLowerCase()), r.sku, r.name, r.unit || "each", r.price, r.tax]);
  }
}
/** Check first, then import. The import checks again, and either every row is added or none is. */
export async function importRows(_: ImportState, f: FormData): Promise<ImportState> {
  await loadLocale();
  const ctx = await requireCtx(), kind = String(f.get("kind")) as ImportKind, no = (m: string) => ({ error: trMessage(m) });
  if (!Object.hasOwn(NEEDS, kind)) return no("Choose what to import.");
  const need = NEEDS[kind]; if (!ctx.has("create", need.resource) || (need.module && !ctx.modules.includes(need.module))) return no("You don't have permission to do that here.");
  const file = f.get("file"), typed = String(f.get("text") ?? ""); let text = typed;
  if (file instanceof File && file.size > 0) { if (file.size > 2_000_000) return no("That file is too large. Import at most 1000 rows at a time.");
    const bytes = await file.arrayBuffer(); if (new Uint8Array(bytes.slice(0, 2)).join() === "80,75") return no("That's an Excel workbook. In Excel choose Save as, then CSV, and import that file."); text = decode(bytes); }
  if (!text.trim()) return no("Choose a file or paste your rows.");
  try {
    let mail: { id: string; email: string }[] = [];
    const out = await asUser(ctx.user.id, async (db) => {
      const have = await existing(db, kind, ctx.companyId, ctx.company.timezone), c = checkImport(kind, text, have);
      if (f.get("go") !== "import" || c.problems.length) return { checked: { ready: c.rows.length, skipped: c.skipped, unknown: c.unknown.slice(0, 20), problems: c.problems.slice(0, 50).map((p) => ({ line: p.line, text: trMessage(p.text) })), more: Math.max(0, c.problems.length - 50), sample: c.rows.slice(0, 5).map((r) => nameOf(kind, r)) } };
      if (kind === "people") mail = await invite(db, ctx.companyId, ctx.user.id, c, have); else await write(db, kind, ctx.companyId, ctx.company.timezone, ctx.user.id, c, have); return { done: { added: c.rows.length, skipped: c.skipped } };
    });
    for (let i = 0; i < mail.length; i += 5) await Promise.all(mail.slice(i, i + 5).map((m) => sendInvitation(ctx, m.id, m.email)));
    return out;
  } catch (e) { return no(friendly(e)); }
}
