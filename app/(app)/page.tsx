import { inPlace, placeOf, placeOptions } from "@/lib/data/place";
import { PlaceSelect } from "@/components/ui/PlaceSelect";
import { SavedViews } from "@/components/ui/SavedViews";
import { Columns } from "@/components/ui/Columns";
import { hidden } from "@/lib/rules/table";
import { dateLocale, fmtDateTime } from "@/lib/format";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import { redirect } from "next/navigation";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { Flash } from "@/components/ui/flash";
import { Button, Metric, PageHeader, Panel, Status, type Tone } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";

export const generateMetadata = pageTitle("Command centre");

interface Item { tone: Tone; label: string; text: string; href: string }

export default async function CommandCentre({ searchParams }: { searchParams: Promise<{ at?: string; hide?: string | string[]; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); if (ctx.externalKind) redirect("/portal"); const { ok, err, hide, ...sp } = await searchParams, at = placeOf(sp.at, true), dept = at.startsWith("dept:");
  const uid = ctx.user.id;
  const d = await asUser(uid, async (db) => {
    const n = async (sql: string, p: unknown[] = []) => Number((await db.one<{ n: string }>(sql, p))!.n);
    const has = (m: string) => ctx.modules.includes(m) && (!dept || ["tickets", "documents", "training"].includes(m));
    const out = {
      places: await placeOptions(db, ctx.companyId, true),
      total: await n("select count(*) n from branches where company_id=$1", [ctx.companyId]),
      overdueTasks: await n(`select count(*) n from tasks where company_id=$1 and status in ('open','in_progress','blocked') and due_at < now()${inPlace("branch_id", 2, "department_id")}`, [ctx.companyId, at]),
      openTasks: await n(`select count(*) n from tasks where company_id=$1 and status in ('open','in_progress','blocked')${inPlace("branch_id", 2, "department_id")}`, [ctx.companyId, at]),
      pending: await db.q<{ id: string; title: string; amount_minor: string; branch: string | null }>(`select r.id, r.title, r.amount_minor, b.name branch from approval_requests r left join branches b on b.id = r.branch_id where r.company_id=$1 and r.status='pending' and r.requester_id <> $2${inPlace("r.branch_id", 3, "r.department_id")} order by r.created_at limit 5`, [ctx.companyId, uid, at]),
      pendingTotal: await n(`select coalesce(sum(amount_minor),0) n from approval_requests where company_id=$1 and status='pending'${inPlace("branch_id", 2, "department_id")}`, [ctx.companyId, at]),
      branches: await db.q<{ status: string }>(`select status from branches where company_id=$1${inPlace("id", 2)}`, [ctx.companyId, at]),
      overdueActions: has("inspections") ? await n(`select count(*) n from corrective_actions where company_id=$1 and status = 'open' and due_at < app.today($1)${inPlace("branch_id", 2)}`, [ctx.companyId, at]) : 0,
      openActions: has("inspections") ? await n(`select count(*) n from corrective_actions where company_id=$1 and status <> 'verified'${inPlace("branch_id", 2)}`, [ctx.companyId, at]) : 0,
      avgScore: has("inspections") ? (await db.one<{ a: string | null }>(`select round(avg(score),0) a from inspections where company_id=$1 and status='completed' and not set_aside and completed_at > now() - interval '30 days'${inPlace("branch_id", 2)}`, [ctx.companyId, at]))?.a ?? null : null,
      toVerify: has("inspections") ? await n(`select count(*) n from findings where company_id=$1 and status = 'fixed_pending_verification'${inPlace("branch_id", 2)}`, [ctx.companyId, at]) : 0,
      licences: has("assets") ? await db.q<{ name: string; expires_on: string; gone: boolean }>(`select name, expires_on, expires_on < app.today($1) gone from licences where company_id=$1 and expires_on < app.today($1) + 30${inPlace("branch_id", 2)} order by expires_on limit 3`, [ctx.companyId, at]) : [],
      unacked: has("documents") ? await n("select count(*) n from documents d where d.company_id=$1 and d.status='published' and not exists (select 1 from acknowledgements a where a.document_id=d.id and a.version=d.current_version and a.user_id=$2)", [ctx.companyId, uid]) : 0,
      training: has("training") ? await n("select count(*) n from enrolments where company_id=$1 and user_id=$2 and status <> 'passed'", [ctx.companyId, uid]) : 0,
      urgentTickets: has("tickets") ? await n(`select count(*) n from tickets where company_id=$1 and status in ('open','in_progress') and priority in ('high','urgent')${inPlace("branch_id", 2, "department_id")}`, [ctx.companyId, at]) : 0,
      dues: has("royalties") ? await db.q<{ number: string; due_date: string }>(`select s.number, s.due_date from statements s where s.company_id=$1 and s.status='issued' and s.due_date < app.today($1) and app.statement_outstanding(s.id) > 0${inPlace("s.branch_id", 2)} limit 3`, [ctx.companyId, at]) : [],
      lowStock: has("stock") ? await n(`select count(*) n from stock_reorder r left join stock_levels l on l.branch_id = r.branch_id and l.item_id = r.item_id where r.company_id=$1 and coalesce(l.qty,0) <= r.reorder_point${inPlace("r.branch_id", 2)}`, [ctx.companyId, at]) : 0,
      news: await db.q<{ id: string; title: string; body: string; created_at: string }>("select id, title, body, created_at from announcements where company_id=$1 and withdrawn_at is null and show_until >= app.today($1) order by created_at desc limit 3", [ctx.companyId]),
      people: await n("select count(*) n from public.company_people($1)", [ctx.companyId]),
    };
    return out;
  });

  const go = (href: string) => (at ? `${href}${href.includes("?") ? "&" : "?"}at=${encodeURIComponent(at)}` : href);
  const PARTS = [["news", tr("Announcements")], ["approvals", tr("Waiting for your decision")], ["health", tr("Network health")]] as const, off = hidden(hide, PARTS.map(([k]) => k)), on = (k: string) => !off.includes(k);
  const keep = new URLSearchParams({ ...(at && { at }), ...(off.length > 0 && { hide: off.join(",") }) });
  const items: Item[] = [];
  if (d.overdueTasks) items.push({ tone: "danger", label: tr("Overdue"), text: tr("{0} task{1} past due", d.overdueTasks, d.overdueTasks > 1 ? tr("s are") : tr(" is")), href: go("/tasks?filter=overdue") });
  if (d.overdueActions) items.push({ tone: "danger", label: tr("Overdue"), text: tr("{0} corrective action{1} past due", d.overdueActions, d.overdueActions > 1 ? tr("s are") : tr(" is")), href: go("/inspections?tab=actions") });
  if (d.toVerify) items.push({ tone: "warn", label: tr("To verify"), text: tr("{0} fix{1} waiting for independent verification", d.toVerify, d.toVerify > 1 ? "es" : ""), href: go("/inspections?tab=actions") });
  for (const x of d.dues) items.push({ tone: "danger", label: tr("Unpaid"), text: tr("Royalty statement {0} is past its due date", x.number), href: "/royalties?tab=statements" });
  for (const l of d.licences) items.push({ tone: l.gone ? "danger" : "warn", label: l.gone ? tr("Expired") : tr("Due soon"), text: `${l.name} ${l.gone ? tr("expired") : tr("expires")} ${new Date(l.expires_on).toLocaleDateString(dateLocale())}`, href: "/assets?tab=licences" });
  if (d.unacked) items.push({ tone: "warn", label: tr("Read & confirm"), text: tr("{0} document{1} your acknowledgement", d.unacked, d.unacked > 1 ? tr("s need") : tr(" needs")), href: "/knowledge" });
  if (d.training) items.push({ tone: "info", label: tr("Training"), text: tr("{0} course{1} assigned to you", d.training, d.training > 1 ? "s" : ""), href: "/training" });
  if (d.urgentTickets) items.push({ tone: "warn", label: tr("Urgent"), text: tr("{0} high-priority ticket{1} open", d.urgentTickets, d.urgentTickets > 1 ? "s" : ""), href: go("/tickets") });
  if (d.lowStock) items.push({ tone: "warn", label: tr("Reorder"), text: tr("{0} stock item{1} at or below its reorder point", d.lowStock, d.lowStock > 1 ? tr("s are") : tr(" is")), href: "/stock" });
  if (d.pending.length) items.push({ tone: "info", label: tr("Needs you"), text: tr("{0} request{1} waiting for a decision", d.pending.length, d.pending.length > 1 ? "s" : ""), href: "/approvals" });

  const active = d.branches.filter((b) => b.status === "active").length;
  const steps = [
    { done: d.total > 0, text: tr("Add your first branch"), href: "/branches/new" },
    { done: d.people > 1, text: tr("Invite your team"), href: "/people" },
    { done: d.openTasks > 0, text: tr("Create a task or run a checklist"), href: "/tasks/new" },
    { done: false, text: tr("Review your approval rules and roles"), href: "/approvals?tab=rules" },
  ];
  const firstUse = d.total === 0;

  return (
    <>
      <PageHeader title={tr("Command centre")} description={tr("What needs attention across your network, and what to do next.")} updated={fmtDateTime(new Date(), ctx.company.timezone)} />
      <Flash ok={ok} err={err} />
      {d.total > 0 && <><SavedViews ctx={ctx} page="/" query={keep.toString()} /><div className="mb-3 flex flex-wrap items-end gap-1.5">
        <form role="search" aria-label={tr("Filter the command centre")} className="flex flex-wrap items-end gap-1.5"><PlaceSelect groups={d.places} at={at} />{off.length > 0 && <input type="hidden" name="hide" value={off.join(",")} />}<Button type="submit">{tr("Apply")}</Button></form>
        <Columns path="/" keep={keep} all={PARTS.map(([k, l]) => [k, l])} off={off} label={tr("Panels")} /></div></>}
      {at && <p className="mb-2 text-sm text-muted">{dept ? tr("Tasks, tickets and approvals can belong to a department. Everything else belongs to branches, so it isn't shown here.") : tr("Documents, training and announcements are yours or the whole company's, so they don't change with the place.")}</p>}
      {on("news") && d.news.length > 0 && (
        <Panel title={tr("Announcements")} className="mb-3" action={<Link href="/announcements" className="text-sm font-medium text-brand">{tr("See all")}</Link>}>
          <ul className="divide-y divide-line">{d.news.map((a) => <li key={a.id} className="py-1"><p className="text-sm font-medium">{a.title}</p>{a.body && <p className="line-clamp-3 whitespace-pre-line text-sm text-muted">{a.body}</p>}</li>)}</ul>
        </Panel>
      )}
      {!ctx.company.isSample && (firstUse || d.people <= 1) && (
        <Panel title={tr("Getting started")} className="mb-3 max-w-prose">
          <ol className="space-y-1">
            {steps.map((s, i) => (
              <li key={s.text}><Link href={s.href} className="flex min-h-touch items-center gap-1.5 rounded-md px-1 text-sm hover:bg-sunken">
                <span aria-hidden className={`inline-flex h-3 w-3 items-center justify-center rounded-full text-xs ${s.done ? "bg-ok-bg text-ok" : "bg-sunken text-muted"}`}>{s.done ? "✓" : i + 1}</span>
                <span className={s.done ? "text-muted line-through" : "font-medium"}>{s.text}</span>{s.done && <span className="sr-only">{tr("(done)")}</span>}</Link></li>
            ))}
          </ol>
        </Panel>
      )}
      <div className="grid gap-3 xl:grid-cols-3">
        <Panel title={tr("Needs attention")} className="xl:col-span-2" action={<span className="text-xs text-muted">{tr("{0} item{1}", items.length, items.length === 1 ? "" : "s")}</span>}>
          {items.length === 0 ? <p className="py-1 text-sm text-muted">{tr("Nothing needs attention right now. Overdue work, approvals and expiries will appear here.")}</p> : (
            <ul className="divide-y divide-line">
              {items.map((a, i) => (
                <li key={i}><Link href={a.href} className="flex min-h-touch flex-col items-start gap-0.5 py-1 hover:bg-sunken sm:flex-row sm:items-center sm:gap-2">
                  <span className="sm:w-[9.5rem] sm:shrink-0"><Status tone={a.tone}>{a.label}</Status></span><span className="text-sm">{a.text}</span></Link></li>
              ))}
            </ul>
          )}
        </Panel>
        {on("approvals") && <Panel title={tr("Waiting for your decision")} action={<Link href="/approvals" className="text-sm font-medium text-brand">{tr("Open inbox")}</Link>}>
          {d.pending.length === 0 ? <p className="text-sm text-muted">{tr("No requests are waiting for you.")}</p> : (
            <ul className="space-y-1.5">
              {d.pending.map((a) => (
                <li key={a.id}><Link href={`/approvals?open=${a.id}`} className="block rounded-md border border-line p-1.5 hover:bg-sunken">
                  <span className="flex items-baseline justify-between gap-1"><span className="text-sm font-medium">{a.title}</span>{Number(a.amount_minor) > 0 && <span className="num text-sm font-semibold">{formatMinor(Number(a.amount_minor), ctx.company.currency)}</span>}</span>
                  <span className="text-xs text-muted">{a.branch ?? tr("Company")}</span></Link></li>
              ))}
            </ul>
          )}
        </Panel>}
      </div>
      {on("health") && <><h2 className="mb-1 mt-4 text-sm font-semibold text-muted">{tr("Network health")}</h2>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {!dept && <Metric label={tr("Active branches")} value={tr("{0} of {1}", active, d.branches.length)} href={go("/branches?status=active")} note={d.branches.length ? tr("Open the branch list") : tr("Add your first branch")} />}
        <Metric label={tr("Open tasks")} value={String(d.openTasks)} href={go("/tasks")} note={d.overdueTasks ? tr("{0} overdue", d.overdueTasks) : tr("None overdue")} tone={d.overdueTasks ? "danger" : "neutral"} />
        {!dept && ctx.modules.includes("inspections") && <Metric label={tr("Avg inspection score, 30 days")} value={d.avgScore === null ? tr("No data") : `${d.avgScore}%`} href={go("/inspections")} note={tr("Weighted; a critical failure caps at 70%")} tone={d.avgScore !== null && Number(d.avgScore) < 85 ? "warn" : "neutral"} />}
        {!dept && ctx.modules.includes("inspections") && <Metric label={tr("Open corrective actions")} value={String(d.openActions)} href={go("/inspections?tab=actions")} note={d.overdueActions ? tr("{0} overdue", d.overdueActions) : tr("None overdue")} tone={d.overdueActions ? "danger" : "neutral"} />}
        <Metric label={tr("Awaiting approval")} value={formatMinor(d.pendingTotal, ctx.company.currency)} href="/approvals" note={tr("{0} request{1} for you", d.pending.length, d.pending.length === 1 ? "" : "s")} />
      </div></>}
    </>
  );
}
