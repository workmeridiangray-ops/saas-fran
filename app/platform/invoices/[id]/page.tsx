import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { cardPayments } from "@/lib/billing/provider";
import { lineLabel, type InvoiceLine } from "@/lib/invoice-lines";
import { PageHeader, Panel, Status, TableWrap, Td, Th } from "@/components/ui";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";
import { checkCredit, creditInvoice } from "../../actions";

export const generateMetadata = pageTitle("Invoice");

export default async function PlatformInvoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const staff = await requireStaff(), { id } = await params, { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asService(async (db) => ({
    i: await db.one<{ number: string; company: string; company_id: string; status: string; amount_minor: string; currency: string; period_start: string; period_end: string; due_at: string; paid_at: string | null; lines: InvoiceLine[]; by_card: boolean }>("select i.*, c.name company, exists (select 1 from payment_attempts a where a.invoice_id = i.id and a.status = 'paid') by_card from platform_invoices i join companies c on c.id = i.company_id where i.id = $1", [id]),
    credits: await db.q<{ id: string; number: string; amount_minor: string; reason: string; method: string; status: string; reference: string | null; problem: string | null; created_at: string; who: string | null }>("select k.*, coalesce(nullif(p.display_name,''), p.email) who from platform_credits k left join profiles p on p.id = k.created_by where k.invoice_id = $1 order by k.created_at", [id]) }));
  const { i, credits } = d; if (!i) notFound();
  const m = (n: number | string) => formatMinor(Number(n), i.currency), left = Number(i.amount_minor) - credits.filter((c) => c.status !== "failed").reduce((n, c) => n + Number(c.amount_minor), 0), canAct = staff.role === "super_admin" || staff.role === "billing", card = i.by_card && cardPayments();
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/platform/invoices" className="text-brand underline">{tr("Invoices")}</Link> / {i.number}</nav>
      <PageHeader title={i.number} description={`${i.company} · ${fmtDate(i.period_start)} – ${fmtDate(i.period_end)}`} actions={<Status tone={i.status === "paid" ? "ok" : i.status === "open" ? "warn" : "neutral"}>{tr(titleCase(i.status))}</Status>} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Panel title={tr("Invoice")}><dl className="text-sm">{i.lines.map((l, n) => <div key={n} className="flex justify-between gap-2 py-0.5"><dt>{lineLabel(l)}</dt><dd className="num">{m(l.amount)}</dd></div>)}<div className="flex justify-between gap-2 border-t border-line py-0.5 font-semibold"><dt>{tr("Total")}</dt><dd className="num">{m(i.amount_minor)}</dd></div>
          {left < Number(i.amount_minor) && <div className="flex justify-between gap-2 py-0.5"><dt>{tr("Left after credit notes")}</dt><dd className="num">{m(left)}</dd></div>}</dl>
          <p className="mt-1 text-sm text-muted">{i.paid_at ? (i.by_card ? tr("Paid by card on {0}", fmtDate(i.paid_at)) : tr("Paid {0}", fmtDate(i.paid_at))) : tr("Due {0}", fmtDate(i.due_at))} · <Link className="text-brand underline" href={`/platform/companies/${i.company_id}`}>{i.company}</Link></p></Panel>
        {canAct && i.status === "paid" && left > 0 && <FormCard title={tr("Give money back")}><form action={creditInvoice} className="space-y-2"><input type="hidden" name="id" value={id} /><p className="text-sm text-muted">{tr("This writes a credit note the customer can see. The invoice itself never changes.")}</p>
          <Field label={tr("Amount ({0})", i.currency)} name="amount" inputMode="decimal" required defaultValue={(left / 100).toFixed(2)} hint={tr("At most {0}.", m(left))} /><Field label={tr("Reason")} name="reason" required maxLength={500} />
          <Select label={tr("How")} name="method" options={[...(card ? [{ value: "card", label: tr("Back to the card that paid, through Stripe") }] : []), { value: "other", label: tr("Already sent another way") }]} />
          <Field label={tr("Reference")} name="reference" maxLength={200} hint={tr("Needed when it was sent another way, such as by bank transfer.")} /><SubmitButton pending={tr("Sending…")}>{tr("Write credit note")}</SubmitButton></form></FormCard>}
      </div>
      {credits.length > 0 && <><h2 className="mb-1 mt-3 text-sm font-semibold text-muted">{tr("Credit notes")}</h2><TableWrap label={tr("Credit notes")}><thead><tr><Th>{tr("Number")}</Th><Th>{tr("When")}</Th><Th num>{tr("Amount")}</Th><Th>{tr("Reason")}</Th><Th>{tr("Money")}</Th></tr></thead>
        <tbody>{credits.map((c) => <tr key={c.id}><Td className="font-medium">{c.number}</Td><Td>{fmtDateTime(c.created_at)}<span className="block text-xs text-muted">{c.who ?? "—"}</span></Td><Td num>{m(c.amount_minor)}</Td><Td>{c.reason}</Td>
          <Td><Status tone={c.status === "done" ? "ok" : c.status === "failed" ? "danger" : "warn"}>{c.status === "done" ? tr("Sent back") : c.status === "failed" ? tr("Not sent") : tr("On its way")}</Status>{c.reference && <span className="block break-all text-xs text-muted">{c.reference}</span>}{c.problem && <span className="block text-xs text-danger">{c.problem}</span>}
            {c.status === "pending" && canAct && <form action={checkCredit}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="invoice" value={id} /><SubmitButton variant="secondary" pending="…">{tr("Ask Stripe again")}</SubmitButton></form>}</Td></tr>)}</tbody></TableWrap></>}
    </>
  );
}
