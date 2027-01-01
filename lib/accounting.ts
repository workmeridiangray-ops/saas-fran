import type { Db } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import { journal, type Account, type Entry } from "@/lib/rules/accounting";

/** What the person may see of the period, as journal lines. Days are the company's own. `to` is the day after the last. */
export async function accountingRows(db: Db, ctx: Ctx, from: string, to: string): Promise<{ rows: string[][]; entries: Entry[] }> {
  const c = ctx.companyId, tz = ctx.company.timezone, day = (col: string) => `(${col} at time zone '${tz.replaceAll("'", "''")}')::date`, out: Entry[] = [];
  const add = async (kind: Entry["kind"], sql: string) => { for (const r of await db.q<{ day: string; number: string | null; party: string | null; branch: string | null; amount: string }>(sql, [c, from, to])) out.push({ kind, day: r.day, number: r.number ?? "", party: r.party ?? "", branch: r.branch ?? "", amount: Number(r.amount) }); };
  if (ctx.has("view", "sales")) await add("sales", "select (s.period + interval '1 month' - interval '1 day')::date::text as day, 'SALES-' || b.code || '-' || to_char(s.period, 'YYYYMM') number, '' party, b.name branch, (s.gross_minor - s.exclusions_minor + s.adjustments_minor)::text amount from sales_reports s join branches b on b.id = s.branch_id where s.company_id = $1 and b.partner_id is null and s.period >= date_trunc('month', $2::date) and s.period + interval '1 month' - interval '1 day' >= $2::date and s.period + interval '1 month' - interval '1 day' < $3::date order by 1, 4");
  if (ctx.has("view", "royalties")) {
    await add("royalty", `select ${day("s.issued_at")}::text as day, s.number, p.name party, b.name branch, s.royalty_minor::text amount from statements s join franchise_partners p on p.id = s.partner_id join branches b on b.id = s.branch_id where s.company_id = $1 and s.status = 'issued' and ${day("s.issued_at")} >= $2::date and ${day("s.issued_at")} < $3::date order by 1, 2`);
    await add("credit", `select ${day("n.decided_at")}::text as day, n.number, p.name party, b.name branch, n.amount_minor::text amount from credit_notes n join statements s on s.id = n.statement_id join franchise_partners p on p.id = s.partner_id join branches b on b.id = s.branch_id where n.company_id = $1 and n.status = 'issued' and ${day("n.decided_at")} >= $2::date and ${day("n.decided_at")} < $3::date order by 1, 2`);
    await add("partner_payment", "select y.received_on::text as day, y.reference number, p.name party, '' branch, y.amount_minor::text amount from partner_payments y join franchise_partners p on p.id = y.partner_id where y.company_id = $1 and y.received_on >= $2::date and y.received_on < $3::date order by 1, 2");
  }
  if (ctx.has("view", "purchasing") && ctx.modules.includes("purchasing")) {
    await add("supplier_invoice", "select i.invoice_date::text as day, i.number, p.name party, b.name branch, i.amount_minor::text amount from supplier_invoices i join suppliers p on p.id = i.supplier_id join purchase_orders o on o.id = i.po_id join branches b on b.id = o.branch_id where i.company_id = $1 and i.status in ('approved','paid') and i.invoice_date >= $2::date and i.invoice_date < $3::date order by 1, 2");
    await add("supplier_payment", `select ${day("i.paid_at")}::text as day, i.number, p.name party, b.name branch, i.amount_minor::text amount from supplier_invoices i join suppliers p on p.id = i.supplier_id join purchase_orders o on o.id = i.po_id join branches b on b.id = o.branch_id where i.company_id = $1 and i.paid_at is not null and ${day("i.paid_at")} >= $2::date and ${day("i.paid_at")} < $3::date order by 1, 2`);
  }
  const codes = Object.fromEntries((await db.q<{ key: Account; code: string }>("select key, code from account_codes where company_id = $1", [c])).map((x) => [x.key, x.code]));
  out.sort((a, b) => a.day.localeCompare(b.day));
  return { rows: journal(out, codes, ctx.company.currency), entries: out };
}
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
/** The days asked for, both included; the whole of last month when the address doesn't say. */
export function asked(from: string | null | undefined, until: string | null | undefined, fallback: { from: string; to: string }): { from: string; until: string; to: string } {
  const move = (v: string, n: number) => { const t = new Date(`${v}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  if (from && until && isDay(from) && isDay(until) && from <= until) return { from, until, to: move(until, 1) };
  return { from: fallback.from, until: move(fallback.to, -1), to: fallback.to };
}
