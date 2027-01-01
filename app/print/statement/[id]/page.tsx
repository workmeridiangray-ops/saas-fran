import { loadLocale, pageTitle, tr } from "@/lib/t";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate } from "@/lib/format";
import { Line, Sheet } from "../../Sheet";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("Royalty statement");

export default async function PrintStatement({ params }: { params: Promise<{ id: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "royalties", { module: "royalties", what: tr("royalty statements") }); if (denied) return denied;
  const { id } = await params; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const s = await db.one<{ number: string; period: string; base_minor: string; royalty_minor: string; minimum_applied: boolean; issued_at: string; due_date: string; rule_type: string; rate_bp: number | null; branch: string; partner: string; owed: string; gross_minor: string | null; exclusions_minor: string | null; adjustments_minor: string | null }>(
      `select s.number, s.period::text, s.base_minor, s.royalty_minor, s.minimum_applied, s.issued_at, s.due_date::text, r.type rule_type, r.rate_bp, b.name branch, p.name partner, app.statement_outstanding(s.id)::text owed, x.gross_minor, x.exclusions_minor, x.adjustments_minor
         from statements s join royalty_rules r on r.id = s.rule_id join branches b on b.id = s.branch_id join franchise_partners p on p.id = s.partner_id left join sales_reports x on x.branch_id = s.branch_id and x.period = s.period where s.id = $1 and s.company_id = $2 and s.status = 'issued'`, [id, ctx.companyId]);
    return s ? { s, paid: await db.q<{ received_on: string; reference: string; amount_minor: string }>("select pp.received_on::text, pp.reference, a.amount_minor from payment_allocations a join partner_payments pp on pp.id = a.payment_id where a.statement_id = $1 order by pp.received_on", [id]),
      credits: await db.q<{ number: string; reason: string; amount_minor: string }>("select number, reason, amount_minor from credit_notes where statement_id = $1 and status = 'issued' order by decided_at", [id]) } : null; });
  if (!d) notFound(); const { s } = d, m = (n: string | number) => formatMinor(Number(n), ctx.company.currency);
  // The sales report can be corrected after the statement was issued; only show its parts while they still add up to the statement.
  const parts = s.gross_minor !== null && Number(s.gross_minor) - Number(s.exclusions_minor) + Number(s.adjustments_minor) === Number(s.base_minor);
  return (
    <Sheet back={`/royalties/${id}`} logo={ctx.branding.logo ? `/api/logo/${ctx.companyId}?v=${ctx.branding.logo}` : null} from={<p className="font-semibold">{ctx.company.name}</p>} title={tr("Royalty statement")} number={s.number} to={<p className="font-medium">{s.partner}<span className="block font-normal">{s.branch}</span></p>}
      facts={[[tr("Month"), s.period.slice(0, 7)], [tr("Issued"), fmtDate(s.issued_at, ctx.company.timezone)], [tr("Due"), fmtDate(s.due_date)]]}>
      <dl>{parts && <><Line label={tr("Gross sales")} value={m(s.gross_minor!)} /><Line label={tr("Exclusions")} value={m(0 - Number(s.exclusions_minor))} /><Line label={tr("Adjustments")} value={m(s.adjustments_minor!)} /></>}
        <Line label={tr("Net sales")} value={m(s.base_minor)} /><Line label={<>{s.rule_type === "fixed" ? tr("Royalty, fixed fee") : tr("Royalty at {0}%", (s.rate_bp! / 100).toFixed(2))}{s.minimum_applied && ` (${tr("minimum applied")})`}</>} value={m(s.royalty_minor)} />
        {d.credits.map((c) => <Line key={c.number} label={`${tr("Credit note")} ${c.number}: ${c.reason}`} value={m(-Number(c.amount_minor))} />)}
        {d.paid.map((p, i) => <Line key={i} label={`${tr("Paid {0}", fmtDate(p.received_on))}${p.reference ? ` · ${p.reference}` : ""}`} value={m(-Number(p.amount_minor))} />)}
        <Line strong label={tr("Still owed")} value={m(s.owed)} /></dl>
    </Sheet>
  );
}
