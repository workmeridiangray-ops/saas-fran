import { loadLocale, pageTitle, tr, trMessage } from "@/lib/t";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { instructions } from "@/lib/billing/provider";
import { lineLabel, type InvoiceLine } from "@/lib/invoice-lines";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, titleCase } from "@/lib/format";
import { Line, Sheet } from "../../Sheet";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("Invoice");

/** The platform's own invoice to this company. INVOICE_SELLER holds the seller's legal details. */
export default async function PrintInvoice({ params }: { params: Promise<{ id: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "billing", { what: tr("billing") }); if (denied) return denied;
  const { id } = await params; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const i = await asUser(ctx.user.id, (db) => db.one<{ number: string; status: string; amount_minor: string; currency: string; period_start: string; period_end: string; due_at: string; paid_at: string | null; created_at: string; plan: string | null; lines: InvoiceLine[] }>(
    "select i.number, i.status, i.amount_minor, i.currency, i.period_start, i.period_end, i.due_at, i.paid_at, i.created_at, i.lines, (select p.name from plans p where p.id = i.plan_id limit 1) plan from platform_invoices i where i.id = $1 and i.company_id = $2", [id, ctx.companyId]));
  if (!i) notFound(); const credits = await asUser(ctx.user.id, (db) => db.q<{ number: string; amount_minor: string; reason: string; created_at: string }>("select number, amount_minor, reason, created_at from platform_credits where invoice_id = $1 and status <> 'failed' order by created_at", [id]));
  const tz = ctx.company.timezone;
  return (
    <Sheet back="/billing" from={<p className="whitespace-pre-line">{(process.env.INVOICE_SELLER || "Network Manager").replaceAll("\\n", "\n")}</p>} title={tr("Invoice")} number={i.number} to={<p className="font-medium">{ctx.company.name}</p>}
      facts={[[tr("Date"), fmtDate(i.created_at, tz)], [tr("Due"), fmtDate(i.due_at, tz)], [tr("Status"), tr(titleCase(i.status))]]}>
      <dl>{i.lines.length > 1 ? <><p className="text-sm text-muted">{tr("For {0} to {1}", fmtDate(i.period_start), fmtDate(i.period_end))}</p>{i.lines.map((l, n) => <Line key={n} label={lineLabel(l)} value={formatMinor(Number(l.amount), i.currency)} />)}</> : <Line label={tr("{0} plan, {1} to {2}", i.plan ?? "—", fmtDate(i.period_start), fmtDate(i.period_end))} value={formatMinor(Number(i.amount_minor), i.currency)} />}<Line strong label={tr("Total")} value={formatMinor(Number(i.amount_minor), i.currency)} />{credits.map((c) => <Line key={c.number} label={tr("Credit note {0}, {1}: {2}", c.number, fmtDate(c.created_at, tz), c.reason)} value={formatMinor(-Number(c.amount_minor), i.currency)} />)}</dl>
      {i.paid_at ? <p className="mt-3 text-sm">{tr("Paid {0}", fmtDate(i.paid_at, tz))}</p> : i.status === "open" && <p className="mt-3 text-sm">{trMessage(instructions(i))}</p>}
    </Sheet>
  );
}
