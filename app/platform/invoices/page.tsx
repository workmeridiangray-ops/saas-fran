import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { markInvoicePaid, refundAttempt, voidInvoice } from "../actions";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate } from "@/lib/format";

export const generateMetadata = pageTitle("Invoices");

export default async function Invoices({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const staff = await requireStaff(); const { status = "open", page, ok, err } = await searchParams, pg = pageOf(page);
  const rows = await asService((db) => db.q<{ id: string; number: string; company: string; company_id: string; status: string; amount_minor: string; currency: string; due_at: string; paid_at: string | null }>(
    `select i.id, i.number, c.name company, c.id company_id, i.status, i.amount_minor, i.currency, i.due_at, i.paid_at from platform_invoices i join companies c on c.id = i.company_id where ($1 = '' or i.status = $1) order by i.due_at desc, i.id ${pg.sql}`, [status]));
  const problems = await asService((db) => db.q<{ id: string; number: string; company: string; status: string; detail: string | null; session_id: string; settled_at: string }>(
    "select a.id, i.number, c.name company, a.status, a.detail, a.session_id, a.settled_at from payment_attempts a join platform_invoices i on i.id = a.invoice_id join companies c on c.id = i.company_id where a.status in ('mismatch','duplicate') and a.refunded_at is null order by a.settled_at desc limit 20"));
  const canAct = staff.role === "super_admin" || staff.role === "billing";
  const more = trim(rows);
  return (
    <>
      <PageHeader title={tr("Invoices")} description={tr("Subscription invoices from companies to the platform. Royalties between franchise partners and brands are not shown here.")} /><Flash ok={ok} err={err} />
      {problems.length > 0 && <div className="mb-3 max-w-prose"><Alert tone="warn" title={tr("Card payments to review in Stripe")}><ul className="space-y-0.5">{problems.map((x) => <li key={x.id}>{x.number} · {x.company}: {x.detail ?? x.status} <span className="text-xs">({x.session_id})</span>{canAct && <form action={refundAttempt}><input type="hidden" name="id" value={x.id} /><SubmitButton variant="secondary" pending="…">{tr("Refund this payment")}<span className="sr-only"> {x.number}</span></SubmitButton></form>}</li>)}</ul></Alert></div>}
      <div className="mb-2 flex gap-1">{["open", "paid", "void", ""].map((s) => <Link key={s} href={`/platform/invoices?status=${s}`} aria-current={status === s ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${status === s ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{s ? s[0]!.toUpperCase() + s.slice(1) : tr("All")}</Link>)}</div>
      {rows.length === 0 ? <StateMessage title={tr("No invoices here")}>{tr("Invoices are issued automatically when trials end and subscriptions renew.")}</StateMessage> : (
        <TableWrap label={tr("Invoices")}><thead><tr><Th>{tr("Invoice")}</Th><Th>{tr("Company")}</Th><Th>{tr("Due")}</Th><Th num>{tr("Amount")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Actions")}</span></Th></tr></thead>
          <tbody>{rows.map((i) => { const late = i.status === "open" && new Date(i.due_at) < new Date(); return <tr key={i.id}><Td><Link className="font-medium text-brand" href={`/platform/invoices/${i.id}`}>{i.number}</Link></Td><Td><Link className="text-brand" href={`/platform/companies/${i.company_id}`}>{i.company}</Link></Td><Td>{fmtDate(i.due_at)}{late && <> <Status tone="danger">{tr("Overdue")}</Status></>}</Td><Td num>{formatMinor(Number(i.amount_minor), i.currency)}</Td><Td><Status tone={i.status === "paid" ? "ok" : i.status === "open" ? "warn" : "neutral"}>{i.status[0]!.toUpperCase() + i.status.slice(1)}</Status></Td>
            <Td>{i.status === "open" && canAct && <span className="flex gap-1"><form action={markInvoicePaid}><input type="hidden" name="id" value={i.id} /><SubmitButton variant="secondary" pending="…">{tr("Mark paid")}</SubmitButton></form><form action={voidInvoice}><input type="hidden" name="id" value={i.id} /><SubmitButton variant="danger" pending="…">{tr("Void")}</SubmitButton></form></span>}</Td></tr>; })}</tbody></TableWrap>)}
      <Pages path={`/platform/invoices`} keep={{ status }} n={pg.n} shown={rows.length} more={more} />
    </>
  );
}
