import { tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import { addAddon, removeAddon, applyCode, saveBillingContacts } from "./actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Panel, Status } from "@/components/ui";
import { lineLabel, type InvoiceLine } from "@/lib/invoice-lines";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate } from "@/lib/format";

/** Add-ons, the discount code and what the next invoice will say. */
export async function BillingExtras({ ctx, currency, trial }: { ctx: Ctx; currency: string; trial: boolean }) {
  const d = await asUser(ctx.user.id, async (db) => ({
    sold: await db.q<{ id: string; name: string; monthly_price_minor: string; currency: string }>("select id, name, monthly_price_minor, currency from addons where on_sale order by monthly_price_minor, name"),
    have: await db.q<{ id: string; name: string; qty: number; price_minor: string; ends_at: string | null }>("select c.id, a.name, c.qty, c.price_minor, c.ends_at from company_addons c join addons a on a.id = c.addon_id where c.company_id = $1 and (c.ends_at is null or c.ends_at > now()) order by c.added_at", [ctx.companyId]),
    code: await db.one<{ code: string; percent: number | null; amount_minor: string | null; months_left: number | null }>("select code, percent, amount_minor, months_left from coupon_uses where company_id = $1 and (months_left is null or months_left > 0) limit 1", [ctx.companyId]),
    emails: (await db.one<{ e: string | null }>("select billing_email e from subscriptions where company_id = $1", [ctx.companyId]))?.e ?? "",
    lines: (await db.one<{ l: InvoiceLine[] }>("select public.next_invoice($1) l", [ctx.companyId]))?.l ?? [] }));
  const m = (n: number | string) => formatMinor(Number(n), currency), can = ctx.has("configure", "billing"), total = d.lines.reduce((a, l) => a + Number(l.amount), 0);
  return (
    <div className="mt-3 grid items-start gap-3 lg:grid-cols-3">
      <Panel title={tr("Your next invoice")}><dl className="space-y-1 text-sm">{d.lines.map((l, i) => <div key={i} className="flex justify-between gap-2"><dt>{lineLabel(l)}</dt><dd className="num">{m(l.amount)}</dd></div>)}<div className="flex justify-between gap-2 border-t border-line pt-1 font-semibold"><dt>{tr("Total")}</dt><dd className="num">{m(total)}</dd></div></dl>{trial && <p className="mt-1 text-xs text-muted">{tr("Nothing is charged during the trial.")}</p>}</Panel>
      {(d.sold.length > 0 || d.have.length > 0) && <FormCard title={tr("Add-ons")}>
        {d.have.length > 0 && <ul className="divide-y divide-line">{d.have.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span>{a.qty} × {a.name}<span className="block text-xs text-muted">{tr("{0} per month", m(a.qty * Number(a.price_minor)))}</span></span>{a.ends_at ? <Status tone="warn">{tr("Ends {0}", fmtDate(a.ends_at, ctx.company.timezone))}</Status> : can && <form action={removeAddon}><input type="hidden" name="id" value={a.id} /><SubmitButton variant="secondary" aria-label={tr("Remove {0}", a.name)}>{tr("Remove")}</SubmitButton></form>}</li>)}</ul>}
        {can && d.sold.length > 0 && <form action={addAddon} className="space-y-2"><Select label={tr("Add-on")} name="addon" options={d.sold.map((a) => ({ value: a.id, label: tr("{0}, {1} per month", a.name, formatMinor(Number(a.monthly_price_minor), a.currency)) }))} /><Field label={tr("How many")} name="qty" type="number" min={1} max={50} defaultValue="1" required />
          <p className="text-xs text-muted">{trial ? tr("It works straight away and is free until your trial ends.") : tr("It works straight away. Your next invoice includes the days left in this month.")}</p><SubmitButton variant="secondary">{tr("Add")}</SubmitButton></form>}</FormCard>}
      {(can || d.code) && <FormCard title={tr("Discount code")}>{d.code ? <p className="text-sm"><span className="font-semibold">{d.code.code}</span> · {d.code.percent ? tr("{0}% off", d.code.percent) : tr("{0} off", m(d.code.amount_minor!))}<span className="block text-muted">{d.code.months_left === null ? tr("On every invoice") : d.code.months_left === 1 ? tr("On your next invoice") : tr("On your next {0} invoices", d.code.months_left)}</span></p>
        : <form action={applyCode} className="space-y-2"><Field label={tr("Code")} name="code" required autoComplete="off" maxLength={30} /><SubmitButton variant="secondary">{tr("Use code")}</SubmitButton></form>}</FormCard>}
      {can && <FormCard title={tr("Who gets the invoices")}><form action={saveBillingContacts} className="space-y-2"><Field label={tr("Email addresses")} name="emails" defaultValue={d.emails.replaceAll(",", ", ")} placeholder="accounts@example.com" hint={tr("Up to five, with commas between. Invoices, late notices and receipts go here. Leave it empty to send them to the owners.")} /><SubmitButton variant="secondary" pending={tr("Saving…")}>{tr("Save addresses")}</SubmitButton></form></FormCard>}
    </div>
  );
}
