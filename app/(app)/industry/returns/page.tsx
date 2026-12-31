import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { gate, myBranches } from "../data";
import { addReturn } from "../actions";
import { Bars } from "@/components/charts/Bars";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, StateMessage, TableWrap, Td, Th } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Returns");
const REASONS = ["faulty", "wrong_item", "changed_mind", "damaged_in_transit", "recall", "other"], OUTCOMES = ["refund", "exchange", "credit", "refused"], opts = (l: string[]) => l.map((v) => ({ value: v, label: tr(titleCase(v)) }));
export default async function Returns({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const { ctx, denied } = await gate("returns"); if (denied) return denied; const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await myBranches(db, ctx.companyId), items: await db.q<{ value: string; label: string }>("select id value, sku || ' · ' || name label from catalog_items where company_id = $1 and status = 'active' order by name limit 1000", [ctx.companyId]),
    why: await db.q<{ reason: string; n: number }>("select reason, count(*)::int n from returns where company_id = $1 and created_at > now() - interval '90 days' group by 1 order by 2 desc", [ctx.companyId]),
    rows: await db.q<{ id: string; description: string; receipt_ref: string; qty: string; value_minor: string; reason: string; outcome: string; restocked: boolean; branch: string; created_at: string }>("select r.*, b.name branch from returns r join public.industry_branches($1) b on b.id = r.branch_id where r.company_id = $1 order by r.created_at desc limit 200", [ctx.companyId]) }));
  return (
    <><nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/industry" className="text-brand underline">{tr("Industry tools")}</Link> / {tr("Returns")}</nav><PageHeader title={tr("Returns")} description={tr("What came back and why. Sellable items can go straight back into stock; faulty, damaged or recalled ones never can.")} /><Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">{ctx.has("create", "industry") && <FormCard title={tr("Record a return")}><form action={addReturn} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={d.branches} /><Field label={tr("What came back")} name="description" required maxLength={200} /><div className="grid gap-2 sm:grid-cols-3"><Field label={tr("Quantity")} name="qty" type="number" min="0.001" step="0.001" defaultValue="1" required /><Field label={tr("Value ({0})", ctx.company.currency)} name="value" inputMode="decimal" /><Field label={tr("Receipt")} name="receipt_ref" maxLength={80} /></div><div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Reason")} name="reason" options={opts(REASONS)} /><Select label={tr("What was done")} name="outcome" options={opts(OUTCOMES)} /></div>
        {d.items.length > 0 && <><Select label={tr("Catalogue item")} name="item_id" placeholder={tr("Not in the catalogue")} options={d.items} /><label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="restocked" className="h-2 w-2" />{tr("Put back in stock")}</label></>}<Field label={tr("Note")} name="note" maxLength={500} /><SubmitButton pending={tr("Saving…")}>{tr("Record return")}</SubmitButton></form></FormCard>}
        {d.why.length > 0 && <Panel><Bars title={tr("Returns by reason, last 90 days")} rows={d.why.map((w) => ({ label: tr(titleCase(w.reason)), value: w.n }))} time={false} format={(n) => String(n)} /></Panel>}</div>
      <div className="mt-3">{d.rows.length === 0 ? <StateMessage title={tr("No returns yet")}>{tr("They appear here as branches record them.")}</StateMessage> : <TableWrap label={tr("Returns")}><thead><tr><Th>{tr("When")}</Th><Th>{tr("Branch")}</Th><Th>{tr("What")}</Th><Th num>{tr("Qty")}</Th><Th num>{tr("Value")}</Th><Th>{tr("Reason")}</Th><Th>{tr("Outcome")}</Th></tr></thead><tbody>{d.rows.map((r) => <tr key={r.id}><Td>{fmtDateTime(r.created_at, ctx.company.timezone)}</Td><Td>{r.branch}</Td><Td>{r.description}{r.receipt_ref && <span className="block text-xs text-muted">{tr("Receipt {0}", r.receipt_ref)}</span>}</Td><Td num>{Number(r.qty)}</Td><Td num>{formatMinor(Number(r.value_minor), ctx.company.currency)}</Td><Td>{tr(titleCase(r.reason))}</Td><Td>{tr(titleCase(r.outcome))}{r.restocked && <span className="block text-xs text-muted">{tr("Back in stock")}</span>}</Td></tr>)}</tbody></TableWrap>}</div></>
  );
}
