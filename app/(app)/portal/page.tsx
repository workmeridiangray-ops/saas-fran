import Link from "next/link";
import { redirect } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { acknowledgeOrder, declineQuote, planDelivery, sendQuote, submitInvoice } from "./actions";
import { Flash } from "@/components/ui/flash";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { PageHeader, Panel, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";
import { formatMinor } from "@/lib/rules/money";

export const metadata = { title: "My portal" };
interface Order { id: string; company_id: string; number: string; branch: string; status: string; total_minor: string; created_at: string; acknowledged_at: string | null; supplier_note: string | null; expected_on: string | null; billed_minor: string }
interface Quote { id: string; company_id: string; number: string; title: string; details: string; needed_by: string | null; branch: string | null; request_status: string; status: string; amount_minor: string | null; lead_days: number | null; note: string }
const TONE: Record<string, Tone> = { submitted: "info", approved: "ok", paid: "ok", rejected: "danger", invited: "warn", quoted: "info", accepted: "ok", declined: "neutral", not_chosen: "neutral" };
const FILE = <div><label htmlFor="file" className="mb-0.5 block text-sm font-medium">File <span className="font-normal text-muted">(optional, up to 5 MB)</span></label><input id="file" type="file" name="file" className="block min-h-touch text-sm" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv" /></div>;

export default async function Portal({ searchParams }: { searchParams: Promise<{ tab?: string; quote?: string; ok?: string; err?: string }> }) {
  const ctx = await requireCtx(); if (!ctx.externalKind) redirect("/");
  const { ok, err, quote, ...sp } = await searchParams; const supplier = ctx.externalKind === "supplier", auditor = ctx.externalKind === "auditor", tab = sp.tab ?? (supplier ? "orders" : "work");
  const d = await asUser(ctx.user.id, async (db) => {
    const quotes = auditor ? [] : (await db.q<Quote>("select * from portal_quotes()")).filter((q) => q.company_id === ctx.companyId);
    const cur = quote ? quotes.find((q) => q.id === quote) : undefined, reqId = cur ? await db.q<{ id: string; filename: string }>("select * from portal_files('quotes', $1)", [cur.id]) : [];
    return { quotes, cur, mine: reqId,
      orders: supplier ? (await db.q<Order>("select id, company_id, number, branch, status, total_minor::text, created_at, acknowledged_at, supplier_note, to_char(expected_on, 'YYYY-MM-DD') expected_on, billed_minor::text from portal_orders()")).filter((o) => o.company_id === ctx.companyId) : [],
      invoices: supplier && tab === "invoices" ? await db.q<{ id: string; po_id: string; po_number: string; number: string; amount_minor: string; invoice_date: string; status: string; decision_note: string | null; paid_at: string | null }>("select * from portal_invoices()") : [],
      tasks: !supplier ? await db.q<{ id: string; title: string; status: string; due_at: string | null }>("select id, title, status, due_at from tasks where company_id = $1 and status in ('open','in_progress','blocked') order by due_at nulls last, created_at limit 20", [ctx.companyId]) : [],
      inspections: auditor ? await db.q<{ id: string; branch: string; scheduled_for: string | null }>("select i.id, b.name branch, i.scheduled_for from inspections i join branches b on b.id = i.branch_id where i.company_id = $1 and i.status = 'scheduled' order by i.scheduled_for nulls last limit 20", [ctx.companyId]) : [] };
  });
  const money = (n: string | number) => formatMinor(Number(n), ctx.company.currency), waiting = d.quotes.filter((q) => q.status === "invited" && q.request_status === "open").length;
  const link = (k: string, l: string) => <Link key={k} href={`/portal?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const billable = d.orders.filter((o) => o.status !== "cancelled" && Number(o.billed_minor) < Number(o.total_minor));
  return (
    <>
      <PageHeader title="My portal" description={`You have access to ${ctx.company.name} as ${auditor ? "an auditor" : `a ${ctx.externalKind}`}. You only see the work that involves you.`} />
      <Flash ok={ok} err={err} />
      {!auditor && <div className="mb-2 flex flex-wrap gap-1">{supplier ? link("orders", "Orders") : link("work", "Tasks")}{link("quotes", waiting ? `Quotes wanted (${waiting})` : "Quotes")}{supplier && link("invoices", "Invoices")}</div>}
      {tab === "orders" && supplier && (
        <Panel title="Your orders">
          {d.orders.length === 0 ? <p className="text-sm text-muted">No orders yet. New orders appear here as soon as the buyer places them.</p> : (
            <TableWrap label="Orders"><thead><tr><Th>Order</Th><Th>Deliver to</Th><Th>Status</Th><Th num>Total</Th><Th>Placed</Th><Th>Acknowledge</Th><Th>Delivery date</Th></tr></thead>
              <tbody>{d.orders.map((o) => { const open = o.status === "sent" || o.status === "partially_received"; return (
                <tr key={o.id}><Td>{o.number}</Td><Td>{o.branch}</Td><Td><Status tone={o.status === "cancelled" ? "neutral" : "info"}>{titleCase(o.status)}</Status></Td>
                  <Td num>{money(o.total_minor)}</Td><Td>{fmtDateTime(o.created_at, ctx.company.timezone)}</Td>
                  <Td>{o.acknowledged_at ? <span className="text-sm">Acknowledged {fmtDateTime(o.acknowledged_at, ctx.company.timezone)}{o.supplier_note ? ` · “${o.supplier_note}”` : ""}</span>
                    : open ? (<form action={acknowledgeOrder} className="flex items-end gap-1"><input type="hidden" name="id" value={o.id} /><input name="note" aria-label={`Note for order ${o.number}`} placeholder="Delivery note (optional)" maxLength={500} className="min-h-touch w-44 rounded-md border border-line-strong bg-surface px-1 text-sm" /><SubmitButton pending="…">Acknowledge</SubmitButton></form>) : "—"}</Td>
                  <Td>{open ? <form action={planDelivery} className="flex items-end gap-1"><input type="hidden" name="id" value={o.id} /><input type="date" name="on" aria-label={`Delivery date for order ${o.number}`} defaultValue={o.expected_on ?? ""} required className="min-h-touch rounded-md border border-line-strong bg-surface px-1 text-sm" /><SubmitButton variant="secondary" pending="…">Save date</SubmitButton></form> : o.expected_on ? fmtDate(o.expected_on) : "—"}</Td></tr>); })}</tbody></TableWrap>)}
        </Panel>)}
      {tab === "invoices" && supplier && (
        <div className="grid gap-3 lg:grid-cols-2">
          <FormCard title="Send an invoice">{billable.length === 0 ? <p className="text-sm text-muted">Every order is already fully billed.</p> : (
            <form action={submitInvoice} encType="multipart/form-data" className="space-y-2">
              <Select label="Order" name="po_id" options={billable.map((o) => ({ value: o.id, label: `${o.number} · ${money(Number(o.total_minor) - Number(o.billed_minor))} left to bill` }))} />
              <div className="grid gap-2 sm:grid-cols-2"><Field label="Your invoice number" name="number" required maxLength={60} /><Field label="Invoice date" name="date" type="date" required /></div>
              <Field label={`Amount (${ctx.company.currency})`} name="amount" inputMode="decimal" required /><Field label="Note" name="note" maxLength={500} />{FILE}<SubmitButton pending="Sending…">Send invoice</SubmitButton></form>)}</FormCard>
          <Panel title="Your invoices">{d.invoices.length === 0 ? <p className="text-sm text-muted">Nothing sent yet.</p> : <ul className="divide-y divide-line">{d.invoices.map((i) => <li key={i.id} className="flex items-start justify-between gap-2 py-1.5 text-sm"><span><span className="font-medium">{i.number}</span> · {money(i.amount_minor)}<span className="block text-xs text-muted">{i.po_number} · {fmtDate(i.invoice_date)}{i.paid_at ? ` · paid ${fmtDate(i.paid_at)}` : ""}</span>{i.status === "rejected" && i.decision_note && <span className="block text-danger">{i.decision_note}</span>}</span><Status tone={TONE[i.status] ?? "info"}>{i.status === "submitted" ? "With the buyer" : titleCase(i.status)}</Status></li>)}</ul>}</Panel>
        </div>)}
      {tab === "quotes" && !auditor && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title="Quote requests">{d.quotes.length === 0 ? <p className="text-sm text-muted">No quotes have been asked for yet.</p> : <ul className="divide-y divide-line">{d.quotes.map((q) => <li key={q.id} className="flex items-start justify-between gap-2 py-1.5 text-sm"><span><Link href={`/portal?tab=quotes&quote=${q.id}`} className="font-medium text-brand">{q.title}</Link><span className="block text-xs text-muted">{q.number}{q.branch ? ` · ${q.branch}` : ""}{q.needed_by ? ` · needed by ${fmtDate(q.needed_by)}` : ""}</span></span><Status tone={TONE[q.status] ?? "info"}>{q.status === "invited" ? (q.request_status === "open" ? "Waiting for you" : "Closed") : titleCase(q.status)}</Status></li>)}</ul>}</Panel>
          {d.cur && <FormCard title={d.cur.title}><p className="whitespace-pre-line text-sm">{d.cur.details || "No further details."}</p>
            {d.mine.length > 0 && <ul className="text-sm">{d.mine.map((x) => <li key={x.id}><a className="text-brand underline" href={`/api/files/${x.id}`}>{x.filename}</a></li>)}</ul>}
            {d.cur.request_status === "open" ? <><form action={sendQuote} encType="multipart/form-data" className="space-y-2"><input type="hidden" name="id" value={d.cur.id} />
              <div className="grid gap-2 sm:grid-cols-2"><Field label={`Your price (${ctx.company.currency})`} name="amount" inputMode="decimal" required defaultValue={d.cur.amount_minor ? (Number(d.cur.amount_minor) / 100).toFixed(2) : ""} /><Field label="Lead time (days)" name="lead" type="number" min={0} max={730} defaultValue={d.cur.lead_days ?? ""} /></div>
              <Field label="Terms or notes" name="note" maxLength={2000} defaultValue={d.cur.note} />{FILE}<SubmitButton pending="Sending…">{d.cur.status === "quoted" ? "Update quote" : "Send quote"}</SubmitButton></form>
              {d.cur.status !== "declined" && <form action={declineQuote}><input type="hidden" name="id" value={d.cur.id} /><SubmitButton variant="secondary" pending="…">I can&apos;t quote for this</SubmitButton></form>}</>
              : <p className="text-sm font-medium">{d.cur.status === "accepted" ? "Your quote was accepted." : "This request is closed."}{d.cur.amount_minor ? ` You quoted ${money(d.cur.amount_minor)}.` : ""}</p>}</FormCard>}
        </div>)}
      {(tab === "work" || auditor) && !supplier && (
        <Panel title="Your open tasks" action={<Link href="/tasks" className="text-sm font-medium text-brand">All tasks</Link>}>
          {d.tasks.length === 0 ? <p className="text-sm text-muted">Nothing is assigned to you right now.</p> : (
            <ul className="divide-y divide-line">{d.tasks.map((t) => <li key={t.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><Link href={`/tasks/${t.id}`} className="font-medium text-brand">{t.title}</Link><span className="text-xs text-muted">{t.due_at ? `due ${fmtDateTime(t.due_at, ctx.company.timezone)}` : titleCase(t.status)}</span></li>)}</ul>)}
        </Panel>)}
      {auditor && (
        <div className="mt-3"><Panel title="Inspections to do" action={<Link href="/inspections" className="text-sm font-medium text-brand">All inspections</Link>}>
          {d.inspections.length === 0 ? <p className="text-sm text-muted">No inspections are scheduled for you.</p> : (
            <ul className="divide-y divide-line">{d.inspections.map((i) => <li key={i.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><Link href={`/inspections/${i.id}`} className="font-medium text-brand">{i.branch}</Link><span className="text-xs text-muted">{i.scheduled_for ? `scheduled ${fmtDate(i.scheduled_for)}` : ""}</span></li>)}</ul>)}
        </Panel></div>)}
    </>
  );
}
