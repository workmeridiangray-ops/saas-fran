import { loadLocale, pageTitle, tr } from "@/lib/t";
import { redirect } from "next/navigation";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader } from "@/components/ui";
import { dateLocale, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Calendar");
interface Item { day: string; kind: string; title: string; branch: string | null; href: string; closed: boolean }

/** A month of everything with a date, from the records the person can already see. */
export default async function Calendar({ searchParams }: { searchParams: Promise<{ month?: string; branch?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); if (ctx.externalKind) redirect("/portal"); const denied = guard(ctx, "tasks", { what: tr("tasks") }); if (denied) return denied;
  const sp = await searchParams, today = todayIn(ctx.company.timezone), month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7), branch = /^[0-9a-f-]{36}$/i.test(sp.branch ?? "") ? sp.branch! : null;
  const first = new Date(`${month}-01T00:00:00Z`), start = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * 86400_000), iso = (d: Date) => d.toISOString().slice(0, 10), shift = (n: number) => iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1))).slice(0, 7);
  const weeks = Math.ceil((((first.getUTCDay() + 6) % 7) + new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()) / 7), days = Array.from({ length: weeks * 7 }, (_, i) => iso(new Date(start.getTime() + i * 86400_000)));
  const has = (m: string) => ctx.modules.includes(m), part = (on: boolean, sql: string) => (on ? [sql] : []);
  const sql = [
    ...part(has("tasks"), "select (t.due_at at time zone coalesce(b.timezone, $5))::date d, 'Task' kind, t.title, t.branch_id, '/tasks/' || t.id href, t.status = 'done' closed from tasks t left join branches b on b.id = t.branch_id where t.company_id = $1 and t.status <> 'cancelled' and t.due_at is not null"),
    ...part(has("inspections"), "select i.scheduled_for::date, 'Inspection', p.name, i.branch_id, '/inspections/' || i.id, i.status = 'completed' from inspections i join inspection_templates p on p.id = i.template_id where i.company_id = $1 and i.scheduled_for is not null"),
    ...part(has("inspections"), "select c.due_at::date, 'Corrective action', c.description, c.branch_id, '/inspections?tab=actions', c.status = 'verified' from corrective_actions c where c.company_id = $1"),
    ...part(has("assets"), "select l.expires_on, 'Licence expires', l.name, l.branch_id, '/assets?tab=licences', false from licences l where l.company_id = $1"),
    ...part(has("assets"), "select p.next_due, 'Service due', p.title || ': ' || a.name, a.branch_id, '/assets/' || a.id, false from asset_plans p join assets a on a.id = p.asset_id where p.company_id = $1 and p.active"),
    ...part(has("training"), "select (s.starts_at at time zone coalesce(b.timezone, $5))::date, 'Training session', s.title, s.branch_id, '/training/sessions/' || s.id, s.status = 'held' from training_sessions s left join branches b on b.id = s.branch_id where s.company_id = $1 and s.status <> 'cancelled'"),
    ...part(has("marketing"), "select c.starts_on, 'Campaign starts', c.name, null::uuid, '/campaigns/' || c.id, false from campaigns c where c.company_id = $1 and c.status in ('approved', 'closed')"),
    ...part(has("projects"), "select p.target_launch, 'Opening', p.name, p.branch_id, '/projects/' || p.id, p.launched_at is not null from projects p where p.company_id = $1 and p.target_launch is not null")];
  const d = await asUser(ctx.user.id, async (db) => ({
    items: sql.length ? await db.q<Item>(`select x.d::text as day, x.kind, x.title, b.name branch, x.href, x.closed from (${sql.join(" union all ")}) x left join branches b on b.id = x.branch_id where x.d between $2::date and $3::date and ($4::uuid is null or x.branch_id = $4) and $5::text is not null order by x.d, x.closed, x.title limit 2000`, [ctx.companyId, days[0], days.at(-1), branch, ctx.company.timezone]) : [],
    branches: await db.q<{ id: string; name: string }>("select id, name from branches where company_id = $1 and status <> 'closed' order by name", [ctx.companyId]) }));
  const on = Map.groupBy(d.items, (i) => i.day), long = (x: string) => new Date(`${x}T00:00:00Z`).toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }), to = (m: string) => `/calendar?${new URLSearchParams({ month: m, ...(branch && { branch }) })}`;
  const entry = (i: Item, k: number) => <li key={k}><Link href={i.href} className="block rounded-md border border-line bg-surface px-0.5 py-0.5 text-xs hover:bg-sunken max-lg:min-h-touch max-lg:px-1 max-lg:text-sm"><span className="text-muted">{tr(i.kind)}</span> <span className={`break-words font-medium ${i.closed ? "line-through" : ""}`}>{i.title}</span>{i.closed && <span className="sr-only"> {tr("(done)")}</span>}{i.branch && <span className="block text-muted">{i.branch}</span>}</Link></li>;
  return (
    <>
      <PageHeader title={tr("Calendar")} description={tr("Tasks, inspections, expiries, campaigns and openings, each on its day at the branch.")} actions={<><ButtonLink href={to(shift(-1))}>{tr("Previous month")}</ButtonLink><ButtonLink href={to(today.slice(0, 7))}>{tr("This month")}</ButtonLink><ButtonLink href={to(shift(1))}>{tr("Next month")}</ButtonLink></>} />
      <div className="mb-2 flex flex-wrap items-end justify-between gap-1"><h2 className="text-lg font-semibold first-letter:uppercase">{first.toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
        {d.branches.length > 1 && <form className="flex items-end gap-1"><input type="hidden" name="month" value={month} /><div><label htmlFor="cal-branch" className="mb-0.5 block text-xs font-medium text-muted">{tr("Branch")}</label><select id="cal-branch" name="branch" defaultValue={branch ?? ""} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm"><option value="">{tr("All")}</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div><button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-2 text-sm font-medium">{tr("Apply")}</button></form>}</div>
      <table className="hidden w-full table-fixed border-collapse lg:table"><caption className="sr-only">{tr("Calendar")}</caption>
        <thead><tr>{days.slice(0, 7).map((x) => <th key={x} scope="col" className="border border-line bg-sunken px-1 py-0.5 text-left text-xs font-semibold text-muted">{new Date(`${x}T00:00:00Z`).toLocaleDateString(dateLocale(), { weekday: "short", timeZone: "UTC" })}</th>)}</tr></thead>
        <tbody>{Array.from({ length: weeks }, (_, w) => <tr key={w}>{days.slice(w * 7, w * 7 + 7).map((x) => { const list = on.get(x) ?? []; return <td key={x} className={`h-[7rem] border border-line p-0.5 align-top ${x.startsWith(month) ? "bg-surface" : "bg-canvas"}`}><p className={`mb-0.5 px-0.5 text-xs ${x === today ? "font-semibold text-brand" : "text-muted"}`}>{Number(x.slice(8))}{x === today && ` · ${tr("today")}`}</p><ul className="space-y-0.5">{list.slice(0, 4).map(entry)}</ul>{list.length > 4 && <details className="mt-0.5 text-xs"><summary className="cursor-pointer px-0.5 text-brand">{tr("{0} more", list.length - 4)}</summary><ul className="mt-0.5 space-y-0.5">{list.slice(4).map(entry)}</ul></details>}</td>; })}</tr>)}</tbody></table>
      <div className="space-y-2 lg:hidden">{days.filter((x) => x.startsWith(month) && on.has(x)).map((x) => <section key={x}><h3 className="text-sm font-semibold first-letter:uppercase">{long(x)}</h3><ul className="mt-0.5 space-y-0.5">{on.get(x)!.map(entry)}</ul></section>)}</div>
      {d.items.filter((i) => i.day.startsWith(month)).length === 0 && <p className="mt-2 text-sm text-muted">{tr("Nothing has a date in this month.")}</p>}
    </>
  );
}
