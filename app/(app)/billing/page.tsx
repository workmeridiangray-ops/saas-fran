import { loadLocale, pageTitle, tr, trMessage } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { cancelPendingChange, changePlan, closeCompany, payInvoice } from "./actions";
import { cardPayments, instructions } from "@/lib/billing/provider";
import { BillingExtras } from "./Extras";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, ButtonLink, PageHeader, Panel, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { evaluatePlanChange, type PlanDef } from "@/lib/rules/plan-limits";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Plan & billing");
interface PV { plan_id: string; name: string; version: number; monthly_price_minor: string; currency: string; max_branches: number | null; max_users: number | null; storage_mb: number | null; modules: string[] }
const lim = (n: number | null) => (n === null ? tr("Unlimited") : n.toLocaleString("en"));
const INV_TONE: Record<string, Tone> = { open: "warn", paid: "ok", void: "neutral" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ to?: string; changed?: string; paid?: string; cancelled?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "billing", { what: tr("billing") }); if (denied) return denied;
  const { to, changed, paid, cancelled, ok, err } = await searchParams;
  const m = (n: number | string, cur = ctx.company.currency) => formatMinor(Number(n), cur);
  const d = await asUser(ctx.user.id, async (db) => {
    const n = async (sql: string) => Number((await db.one<{ n: string }>(sql, [ctx.companyId]))!.n);
    return {
      plans: await db.q<PV>("select p.id plan_id, p.name, v.version, v.monthly_price_minor, v.currency, v.max_branches, v.max_users, v.storage_mb, v.modules from plans p join lateral (select * from plan_versions where plan_id = p.id order by version desc limit 1) v on true where p.is_public order by v.monthly_price_minor", []),
      sub: await db.one<{ plan_id: string; plan_version: number; status: string; current_period_end: string; pending_plan_id: string | null }>("select plan_id, plan_version, status, current_period_end, pending_plan_id from subscriptions where company_id = $1", [ctx.companyId]),
      extra: (await db.one<{ b: number; u: number; s: number }>("select coalesce(sum(c.qty * a.extra_branches),0)::int b, coalesce(sum(c.qty * a.extra_users),0)::int u, coalesce(sum(c.qty * a.extra_storage_mb),0)::int s from company_addons c join addons a on a.id = c.addon_id where c.company_id = $1 and c.ends_at is null", [ctx.companyId]))!,
      cur: await db.one<PV>("select p.id plan_id, p.name, v.version, v.monthly_price_minor, v.currency, v.max_branches, v.max_users, v.storage_mb, v.modules from app.current_plan($1) v join plans p on p.id = v.plan_id", [ctx.companyId]),
      usage: await (async () => { const u = (await db.one<{ branches: number; users: number; storage_bytes: string }>("select * from public.company_usage($1)", [ctx.companyId]))!; return { branches: u.branches, users: u.users, storageMb: Math.ceil(Number(u.storage_bytes) / 1_048_576) }; })(),
      open: {
        purchasing: await n("select (select count(*) from requisitions where company_id = $1 and status in ('submitted','approved','ordered')) + (select count(*) from purchase_orders where company_id = $1 and status in ('sent','partially_received')) n"),
        inspections: await n("select count(*) n from findings where company_id = $1 and status <> 'verified'"),
        training: await n("select count(*) n from enrolments where company_id = $1 and status <> 'passed'"),
        royalties: await n("select count(*) n from statements where company_id = $1 and (status in ('draft','in_review','approved') or (status = 'issued' and app.statement_outstanding(id) > 0))"),
        tasks: await n("select count(*) n from tasks where company_id = $1 and status in ('open','in_progress','blocked')"),
        tickets: await n("select count(*) n from tickets where company_id = $1 and status in ('open','in_progress')"),
      } as Record<string, number>,
      invoices: await db.q<{ id: string; number: string; status: string; amount_minor: string; currency: string; period_start: string; period_end: string; due_at: string; paid_at: string | null; credited: string }>("select id, number, status, amount_minor, currency, period_start, period_end, due_at, paid_at, (select coalesce(sum(k.amount_minor),0)::text from platform_credits k where k.invoice_id = platform_invoices.id and k.status <> 'failed') credited from platform_invoices where company_id = $1 order by period_start desc", [ctx.companyId]),
    };
  });
  const canConfig = ctx.has("configure", "billing"); const cur = d.cur!;
  const target = to ? d.plans.find((p) => p.plan_id === to && p.plan_id !== cur.plan_id) : undefined;
  const plus = (n: number | null, x: number) => (n === null ? null : n + x);   // add-ons move with the company to its new plan
  const asDef = (p: PV): PlanDef => ({ id: p.plan_id, version: p.version, limits: { branches: plus(p.max_branches, d.extra.b), users: plus(p.max_users, d.extra.u), storageMb: plus(p.storage_mb, d.extra.s) }, modules: p.modules });
  const ev = target && evaluatePlanChange(asDef(target), { ...d.usage, openWorkByModule: d.open, enabledModules: cur.modules });
  const trial = d.sub?.status === "trialing";
  const openInv = d.invoices.filter((i) => i.status === "open");
  return (
    <>
      <PageHeader title={tr("Plan & billing")} description={tr("Your SaaS subscription. Franchise royalties are separate and live under Sales & royalties.")} />
      <Flash ok={ok} err={err} />
      {changed && <div className="mb-2 max-w-prose"><Alert tone="ok" title={changed === "now" ? tr("Plan changed") : tr("Plan change scheduled")}>{changed === "now" ? tr("It applies now, during your trial.") : tr("It starts at your next renewal on {0}. Nothing was deleted and past invoices are unchanged.", fmtDate(d.sub?.current_period_end))}</Alert></div>}
      {paid && <div className="mb-2 max-w-prose">{d.invoices.some((i) => i.number === paid && i.status === "paid")
        ? <Alert tone="ok" title={tr("Payment received")}>{tr("Invoice {0} is paid. Thank you.", paid)}</Alert>
        : <Alert tone="info" title={tr("Confirming your payment")}>{tr("Your card provider is confirming the payment for {0}. This usually takes a few seconds; refresh to check.", paid)}</Alert>}</div>}
      {cancelled && <div className="mb-2 max-w-prose"><Alert tone="info" title={tr("Payment cancelled")}>{tr("Nothing was charged. The invoice is still open.")}</Alert></div>}
      {openInv.length > 0 && <div className="mb-2 max-w-prose"><Alert tone="warn" title={tr("{0} unpaid invoice{1}", openInv.length, openInv.length > 1 ? "s" : "")}>{cardPayments() ? tr("Pay by card below, or by bank transfer. ") : ""}{trMessage(instructions(openInv[0]!))}</Alert></div>}
      <div className="grid gap-3 xl:grid-cols-3">
        <Panel title={tr("Your plan")}><p className="text-lg font-semibold">{cur.name} <Status tone={trial ? "info" : d.sub?.status === "active" ? "ok" : "warn"}>{trial ? tr("Trial") : d.sub ? d.sub.status.replace("_", " ").replace(/^./, (c) => c.toUpperCase()) : ""}</Status></p>
          <p className="text-sm text-muted">{tr("{0} per month · v{1}", m(cur.monthly_price_minor, cur.currency), cur.version)}</p>
          <p className="mt-1 text-sm">{trial ? tr("Trial ends {0}.", fmtDate(d.sub?.current_period_end)) : tr("Renews {0}.", fmtDate(d.sub?.current_period_end))}</p>
          {d.sub?.pending_plan_id && d.sub.pending_plan_id !== cur.plan_id && <div className="mt-1 text-sm"><Status tone="info">{tr("Scheduled")}</Status> {tr("Moving to {0} at renewal.", d.plans.find((p) => p.plan_id === d.sub!.pending_plan_id)?.name)}{canConfig && <form action={cancelPendingChange} className="mt-0.5"><SubmitButton variant="secondary" pending="…">{tr("Keep current plan")}</SubmitButton></form>}</div>}
          <dl className="mt-2 space-y-1 border-t border-line pt-2 text-sm">{([[tr("Branches"), d.usage.branches, cur.max_branches], [tr("Users"), d.usage.users, cur.max_users], [tr("Storage (MB)"), d.usage.storageMb, cur.storage_mb]] as const).map(([l, u, x]) => {
            const full = x !== null && u >= x; return <div key={l} className="flex justify-between"><dt className="text-muted">{l}</dt><dd className={`num ${full ? "font-semibold text-warn" : "font-medium"}`}>{tr("{0} of {1}{2}", u.toLocaleString("en"), lim(x), full && tr(" · limit reached"))}</dd></div>; })}</dl></Panel>
        <div className="xl:col-span-2"><TableWrap label={tr("Compare plans")}><thead><tr><Th>{tr("Plan")}</Th><Th num>{tr("Per month")}</Th><Th num>{tr("Branches")}</Th><Th num>{tr("Users")}</Th><Th num>{tr("Storage MB")}</Th><Th>{tr("Includes")}</Th></tr></thead>
          <tbody>{d.plans.map((p) => <tr key={p.plan_id} className={p.plan_id === to ? "bg-brand-soft" : ""}><Td><span className="font-medium">{p.name}</span> {p.plan_id === cur.plan_id ? <Status tone="info">{tr("Current")}</Status> : canConfig && <Link className="flex min-h-touch items-center whitespace-nowrap text-sm font-medium text-brand" href={`/billing?to=${p.plan_id}`}>{tr("Review change")}</Link>}</Td><Td num>{m(p.monthly_price_minor, p.currency)}</Td><Td num>{lim(p.max_branches)}</Td><Td num>{lim(p.max_users)}</Td><Td num>{lim(p.storage_mb)}</Td><Td className="text-xs text-muted">{p.modules.map((x) => tr(titleCase(x))).join(", ")}</Td></tr>)}</tbody></TableWrap></div>
      </div>
      <BillingExtras ctx={ctx} currency={cur.currency} trial={trial} />
      {target && ev && (
        <section aria-labelledby="chg" className="mt-3 max-w-form space-y-2"><h2 id="chg" className="text-lg font-semibold">{tr("Change to {0}", target.name)}</h2>
          {ev.messages.length === 0 ? <Alert tone="ok" title={tr("Everything fits")}>{tr("You're within every limit of {0} and keep all your modules.", target.name)}</Alert> : <Alert tone="warn" title={tr("Check what changes before you confirm")}><ul className="list-disc space-y-0.5 pl-3">{ev.messages.map((x) => <li key={x}>{trMessage(x)}</li>)}</ul></Alert>}
          <Panel title={tr("Billing effect")}><p className="text-sm">{trial ? tr("Applies now. You'll be invoiced {0} when your trial ends on {1}.", m(target.monthly_price_minor, target.currency), fmtDate(d.sub?.current_period_end)) : tr("New price {0} per month from {1}. Invoices already issued keep their amounts. {2}", m(target.monthly_price_minor, target.currency), fmtDate(d.sub?.current_period_end), Number(target.monthly_price_minor) < Number(cur.monthly_price_minor) ? tr("No refund is issued for the current period.") : "")}</p></Panel>
          <div className="flex flex-wrap gap-1"><form action={changePlan}><input type="hidden" name="to" value={target.plan_id} /><SubmitButton pending={tr("Confirming…")}>{ev.requiresChoice ? tr("Confirm and choose what stays active") : tr("Confirm change")}</SubmitButton></form><ButtonLink href="/billing">{tr("Keep {0}", cur.name)}</ButtonLink></div></section>)}
      <h2 className="mb-1 mt-4 text-sm font-semibold text-muted">{tr("Invoices")}</h2>
      {d.invoices.length === 0 ? <p className="text-sm text-muted">{tr("No invoices yet. Your first one is issued when the trial ends.")}</p> : (
        <TableWrap label={tr("Invoices")}><thead><tr><Th>{tr("Invoice")}</Th><Th>{tr("Period")}</Th><Th>{tr("Due")}</Th><Th num>{tr("Amount")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Pay")}</span></Th></tr></thead>
          <tbody>{d.invoices.map((i) => <tr key={i.id}><Td className="font-medium"><Link className="text-brand" href={`/print/invoice/${i.id}`}>{i.number}<span className="sr-only"> {tr("Print or save as PDF")}</span></Link></Td><Td>{fmtDate(i.period_start)} – {fmtDate(i.period_end)}</Td><Td>{fmtDate(i.due_at, ctx.company.timezone)}</Td><Td num>{m(i.amount_minor, i.currency)}{Number(i.credited) > 0 && <span className="block text-xs text-muted">{tr("{0} credited", m(i.credited, i.currency))}</span>}</Td><Td><Status tone={INV_TONE[i.status] ?? "neutral"}>{tr(titleCase(i.status))}</Status>{i.paid_at && <span className="block text-xs text-muted">{tr("Paid {0}", fmtDate(i.paid_at, ctx.company.timezone))}</span>}</Td><Td>{i.status === "open" && canConfig && cardPayments() && <form action={payInvoice}><input type="hidden" name="id" value={i.id} /><SubmitButton pending={tr("Opening checkout…")}>{tr("Pay by card")}</SubmitButton></form>}</Td></tr>)}</tbody></TableWrap>)}
      {canConfig && (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <Panel title={tr("Export your data")}><p className="mb-1 text-sm text-muted">{tr("Download everything in your workspace as one JSON file. Available any time, including after a suspension or during closure.")}</p><ButtonLink href="/api/export/company">{tr("Download company data (JSON)")}</ButtonLink></Panel>
          <FormCard title={tr("Close this company")}><p className="text-sm text-muted">{tr("Closing makes the workspace read-only for everyone except billing and export. Download your data first. After the retention period your data is deleted.")}</p>
            <form action={closeCompany} className="space-y-2"><Field label={tr("Type “{0}” to confirm", ctx.company.name)} name="confirm" autoComplete="off" /><SubmitButton variant="danger" pending={tr("Closing…")}>{tr("Start closure")}</SubmitButton></form></FormCard>
        </div>)}
    </>
  );
}
