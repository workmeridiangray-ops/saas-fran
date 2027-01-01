import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addRule, applyPayment, prepareStatement, recordPayment, submitSales } from "./actions";
import { DailySales } from "./DailySales";
import { MonthEnd } from "./MonthEnd";
import { branchOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, ButtonLink, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, titleCase, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Sales & royalties");
const TONE: Record<string, Tone> = { draft: "neutral", in_review: "info", approved: "ok", issued: "warn", void: "neutral" };

export default async function Royalties({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; branch?: string; day?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const all = ctx.has("view", "royalties"), denied = guard(ctx, all ? "royalties" : "sales", { module: "royalties", what: tr("sales and royalties") }); if (denied) return denied;
  const sp = await searchParams, pg = pageOf(sp.page), { branch, day, ok, err } = sp, tab = all ? sp.tab ?? "statements" : sp.tab === "sales" ? "sales" : "daily";   // those who only send sales see those two tabs
  const m = (n: number | string) => formatMinor(Number(n), ctx.company.currency);
  const d = await asUser(ctx.user.id, async (db) => ({
    branches: await branchOptions(db, ctx.companyId),
    partners: await db.q<{ id: string; name: string }>("select id, name from franchise_partners where company_id = $1 and status = 'active' order by name", [ctx.companyId]),
    rules: await db.q<{ id: string; partner: string | null; version: number; type: string; rate_bp: number | null; fixed_minor: string | null; minimum_minor: string | null; effective_from: string; effective_to: string | null }>("select r.id, p.name partner, r.version, r.type, r.rate_bp, r.fixed_minor::text, r.minimum_minor::text, r.effective_from::text, r.effective_to::text from royalty_rules r left join franchise_partners p on p.id = r.partner_id where r.company_id = $1 order by p.name nulls first, r.effective_from desc", [ctx.companyId]),
    sales: await db.q<{ id: string; branch: string; period: string; gross_minor: string; exclusions_minor: string; adjustments_minor: string; partner: string | null; stmt: string | null }>(`select s.id, b.name branch, s.period::text, s.gross_minor, s.exclusions_minor, s.adjustments_minor, p.name partner, (select id::text from statements t where t.branch_id = s.branch_id and t.period = s.period and t.status <> 'void') stmt from sales_reports s join branches b on b.id = s.branch_id left join franchise_partners p on p.id = b.partner_id where s.company_id = $1 order by s.period desc, b.name ${pg.sql}`, [ctx.companyId]),
    statements: await db.q<{ id: string; number: string | null; period: string; status: string; royalty_minor: string; due_date: string | null; branch: string; partner: string; outstanding: string; disputed: boolean }>(`select exists (select 1 from statement_disputes x where x.statement_id = s.id and x.status = 'open') disputed, s.id, s.number, s.period::text, s.status, s.royalty_minor, s.due_date::text, b.name branch, p.name partner, case when s.status = 'issued' then app.statement_outstanding(s.id) else s.royalty_minor end::text outstanding from statements s join branches b on b.id = s.branch_id join franchise_partners p on p.id = s.partner_id where s.company_id = $1 order by s.period desc, b.name ${pg.sql}`, [ctx.companyId]),
    aged: await db.q<{ partner: string; current: string; d30: string; d60: string; d90: string; total: string }>(
      `select partner, coalesce(sum(owed) filter (where late <= 0),0)::text current, coalesce(sum(owed) filter (where late between 1 and 30),0)::text d30, coalesce(sum(owed) filter (where late between 31 and 60),0)::text d60, coalesce(sum(owed) filter (where late > 60),0)::text d90, sum(owed)::text total
         from (select p.name partner, app.statement_outstanding(s.id) owed, app.today(s.company_id) - s.due_date late from statements s join franchise_partners p on p.id = s.partner_id where s.company_id = $1 and s.status = 'issued') x where owed > 0 group by partner order by sum(owed) desc`, [ctx.companyId]),
    payments: await db.q<{ id: string; partner: string; amount_minor: string; received_on: string; reference: string; allocated: string }>(`select pp.id, p.name partner, pp.amount_minor, pp.received_on::text, pp.reference, coalesce((select sum(amount_minor) from payment_allocations a where a.payment_id = pp.id),0)::text allocated from partner_payments pp join franchise_partners p on p.id = pp.partner_id where pp.company_id = $1 order by pp.received_on desc, pp.id ${pg.sql}`, [ctx.companyId]),
  }));
  const today = todayIn(ctx.company.timezone);
  const sum = (k: "current" | "d30" | "d60" | "d90") => d.aged.reduce((n, a) => n + Number(a[k]), 0), aged = { current: sum("current"), d30: sum("d30"), d60: sum("d60"), d90: sum("d90") };
  const tabLink = (k: string, l: string) => <Link key={k} href={`/royalties?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const ruleText = (r: (typeof d.rules)[number]) => r.type === "fixed" ? tr("Fixed {0}", m(r.fixed_minor!)) : r.type === "percent" ? tr("{0}% of net sales", (r.rate_bp! / 100).toFixed(2)) : tr("{0}% of net sales, minimum {1}", (r.rate_bp! / 100).toFixed(2), m(r.minimum_minor!));
  const month = todayIn(ctx.company.timezone).slice(0, 7);
  const moreSales = trim(d.sales), moreStatements = trim(d.statements), morePaid = trim(d.payments);
  return (
    <>
      <PageHeader title={tr("Sales & royalties")} description={all ? tr("Franchise partners pay your brand. This is separate from your own SaaS subscription.") : tr("Send what each day and month took at your branch.")} actions={<>{ctx.has("export", "royalties") && <ButtonLink href="/royalties/accounting">{tr("Accounting export")}</ButtonLink>}{ctx.has("create", "sales") && <ButtonLink href={tab === "daily" ? "/import?kind=daily" : "/import?kind=sales"}>{tab === "daily" ? tr("Import from a till") : tr("Import past sales")}</ButtonLink>}</>} /><Flash ok={ok} err={err} />
      <div className="mb-2 flex flex-wrap gap-1">{all && tabLink("statements", tr("Statements"))}{tabLink("daily", tr("Daily sales"))}{tabLink("sales", tr("Sales reports"))}{all && <>{tabLink("payments", tr("Payments"))}{tabLink("rules", tr("Rules"))}{tabLink("close", tr("Month end"))}</>}</div>
      {tab === "close" && <MonthEnd ctx={ctx} />}
      {tab === "daily" && <DailySales ctx={ctx} branch={branch} day={day} />}
      {tab === "statements" && (<>
        <div className="mb-2 grid gap-2 sm:grid-cols-4">{[[tr("Not yet due"), aged.current], [tr("1–30 days late"), aged.d30], [tr("31–60 days late"), aged.d60], [tr("Over 60 days late"), aged.d90]].map(([l, v]) => <Panel key={String(l)}><p className="text-xs text-muted">{l}</p><p className="num !text-left text-xl font-semibold">{m(Number(v))}</p></Panel>)}</div>
        {d.aged.length > 0 && <div className="mb-3"><TableWrap label={tr("Owed by partner")}><thead><tr><Th>{tr("Partner")}</Th><Th num>{tr("Not yet due")}</Th><Th num>{tr("1–30 days late")}</Th><Th num>{tr("31–60 days late")}</Th><Th num>{tr("Over 60 days late")}</Th><Th num>{tr("Total owed")}</Th></tr></thead>
          <tbody>{d.aged.map((a) => <tr key={a.partner}><Td>{a.partner}</Td><Td num>{m(a.current)}</Td><Td num>{m(a.d30)}</Td><Td num>{m(a.d60)}</Td><Td num>{m(a.d90)}</Td><Td num className="font-semibold">{m(a.total)}</Td></tr>)}</tbody></TableWrap></div>}
        {d.statements.length === 0 ? <StateMessage title={tr("No statements yet")}>{tr("Submit a franchise branch's monthly sales, then draft its royalty statement from the Sales reports tab.")}</StateMessage> : (
          <TableWrap label={tr("Statements")}><thead><tr><Th>{tr("Statement")}</Th><Th>{tr("Partner · branch")}</Th><Th>{tr("Period")}</Th><Th num>{tr("Royalty")}</Th><Th num>{tr("Outstanding")}</Th><Th>{tr("Due")}</Th><Th>{tr("Status")}</Th></tr></thead>
            <tbody>{d.statements.map((s) => { const late = s.status === "issued" && Number(s.outstanding) > 0 && s.due_date && s.due_date < today; return <tr key={s.id}><Td><Link className="font-medium text-brand" href={`/royalties/${s.id}`}>{s.number ?? tr("Draft")}</Link></Td><Td>{s.partner}<span className="block text-xs text-muted">{s.branch}</span></Td><Td>{s.period.slice(0, 7)}</Td><Td num>{m(s.royalty_minor)}</Td><Td num>{s.status === "issued" ? m(s.outstanding) : "—"}</Td><Td>{s.due_date ? fmtDate(s.due_date) : "—"}</Td><Td>{s.disputed && <span className="mr-0.5"><Status tone="warn">{tr("Disputed")}</Status></span>}<Status tone={TONE[s.status] ?? "neutral"}>{tr(titleCase(s.status))}</Status>{late && <> <Status tone="danger">{tr("Overdue")}</Status></>}{s.status === "issued" && Number(s.outstanding) === 0 && <> <Status tone="ok">{tr("Paid")}</Status></>}</Td></tr>; })}</tbody></TableWrap>)}
      </>)}
      {tab === "sales" && (<div className="space-y-3">
        {d.sales.length === 0 ? <StateMessage title={tr("No sales reports yet")}>{tr("Each branch reports gross sales per month. Franchise branches' reports become royalty statements.")}</StateMessage> : (
          <TableWrap label={tr("Sales reports")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Month")}</Th><Th num>{tr("Gross")}</Th><Th num>{tr("Exclusions")}</Th><Th num>{tr("Adjustments")}</Th><Th>{tr("Statement")}</Th></tr></thead>
            <tbody>{d.sales.map((s) => <tr key={s.id}><Td>{s.branch}{s.partner && <span className="block text-xs text-muted">{s.partner}</span>}</Td><Td>{s.period.slice(0, 7)}</Td><Td num>{m(s.gross_minor)}</Td><Td num>{m(s.exclusions_minor)}</Td><Td num>{m(s.adjustments_minor)}</Td>
              <Td>{s.stmt ? <Link className="font-medium text-brand" href={`/royalties/${s.stmt}`}>{tr("Open¦do")}</Link> : s.partner && ctx.has("create", "royalties") ? <form action={prepareStatement}><input type="hidden" name="sales_id" value={s.id} /><SubmitButton variant="secondary" pending={tr("Drafting…")}>{tr("Draft statement")}</SubmitButton></form> : <span className="text-muted">{s.partner ? "—" : tr("No royalty")}</span>}</Td></tr>)}</tbody></TableWrap>)}
        {ctx.has("create", "sales") && d.branches.length > 0 && <FormCard title={tr("Submit monthly sales")}><form action={submitSales} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={d.branches.map((b) => ({ value: b.id, label: b.name }))} /><Field label={tr("Month")} name="period" type="month" defaultValue={month} required />
          <div className="grid gap-2 sm:grid-cols-3"><Field label={tr("Gross sales ({0})", ctx.company.currency)} name="gross" inputMode="decimal" required /><Field label={tr("Exclusions")} name="exclusions" inputMode="decimal" defaultValue="0" hint={tr("Taxes, refunds excluded by agreement")} /><Field label={tr("Adjustments (+/−)")} name="adjustments" inputMode="decimal" defaultValue="0" /></div><Field label={tr("Note")} name="note" /><SubmitButton pending={tr("Submitting…")}>{tr("Submit sales")}</SubmitButton></form></FormCard>}
      </div>)}
      {tab === "payments" && (<div className="space-y-3">
        {d.payments.length === 0 ? <StateMessage title={tr("No payments recorded")}>{tr("Record money received from a franchise partner. It is applied to their oldest issued statements first.")}</StateMessage> : (
          <TableWrap label={tr("Payments")}><thead><tr><Th>{tr("Partner")}</Th><Th>{tr("Received")}</Th><Th>{tr("Reference")}</Th><Th num>{tr("Amount")}</Th><Th num>{tr("Applied")}</Th><Th num>{tr("Unapplied")}</Th></tr></thead>
            <tbody>{d.payments.map((p) => <tr key={p.id}><Td>{p.partner}</Td><Td>{fmtDate(p.received_on)}</Td><Td>{p.reference || "—"}</Td><Td num>{m(p.amount_minor)}</Td><Td num>{m(p.allocated)}</Td><Td num>{m(Number(p.amount_minor) - Number(p.allocated))}{Number(p.amount_minor) > Number(p.allocated) && ctx.has("pay", "royalties") && d.aged.some((a) => a.partner === p.partner) && <form action={applyPayment} className="mt-0.5"><input type="hidden" name="id" value={p.id} /><SubmitButton variant="secondary" pending="…">{tr("Apply to what they owe")}</SubmitButton></form>}</Td></tr>)}</tbody></TableWrap>)}
        {ctx.has("pay", "royalties") && d.partners.length > 0 && <FormCard title={tr("Record a payment")}><form action={recordPayment} className="space-y-2"><Select label={tr("Partner")} name="partner_id" options={d.partners.map((p) => ({ value: p.id, label: p.name }))} /><div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Amount ({0})", ctx.company.currency)} name="amount" inputMode="decimal" required /><Field label={tr("Received on")} name="received_on" type="date" defaultValue={today} required /></div><Field label={tr("Reference")} name="reference" /><SubmitButton pending={tr("Recording…")}>{tr("Record and apply")}</SubmitButton></form></FormCard>}
      </div>)}
      {tab === "rules" && (<div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Rules")}>{d.rules.length === 0 ? <p className="text-sm text-muted">{tr("No rules yet. Add a company-wide default, or one per partner.")}</p> : <ul className="divide-y divide-line">{d.rules.map((r) => <li key={r.id} className="py-1 text-sm"><span className="font-medium">{r.partner ?? tr("Company default")}</span> <span className="text-xs text-muted">v{r.version}</span><span className="block text-xs text-muted">{tr("{0} · {1} to {2}", ruleText(r), fmtDate(r.effective_from), r.effective_to ? fmtDate(r.effective_to) : tr("open-ended"))}</span></li>)}</ul>}
          <p className="mt-1 text-xs text-muted">{tr("A statement keeps the rule version it was calculated with.")}</p></Panel>
        {ctx.has("configure", "royalties") ? <FormCard title={tr("Add a rule")}><form action={addRule} className="space-y-2"><Select label={tr("Applies to")} name="partner_id" placeholder={tr("Company default")} options={d.partners.map((p) => ({ value: p.id, label: p.name }))} />
          <Select label={tr("Type")} name="type" options={[{ value: "percent", label: tr("Percentage of net sales") }, { value: "percent_with_minimum", label: tr("Percentage with a minimum guarantee") }, { value: "fixed", label: tr("Fixed monthly fee") }]} />
          <div className="grid gap-2 sm:grid-cols-3"><Field label={tr("Rate %")} name="rate" inputMode="decimal" /><Field label={tr("Minimum")} name="minimum" inputMode="decimal" /><Field label={tr("Fixed fee")} name="fixed" inputMode="decimal" /></div>
          <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Effective from")} name="from" type="date" required /><Field label={tr("Until (optional)")} name="to" type="date" /></div><SubmitButton pending={tr("Saving…")}>{tr("Add rule")}</SubmitButton></form></FormCard> : <Alert tone="info" title={tr("You can view rules but not change them")} />}
      </div>)}
      {["statements", "sales", "payments"].includes(tab) && <Pages path="/royalties" keep={{ tab }} n={pg.n} shown={(tab === "sales" ? d.sales : tab === "payments" ? d.payments : d.statements).length} more={(tab === "sales" ? moreSales : tab === "payments" ? morePaid : moreStatements)} />}
    </>
  );
}
