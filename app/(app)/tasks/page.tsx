import { inPlace, placeOf, placeOptions } from "@/lib/data/place";
import { PlaceSelect } from "@/components/ui/PlaceSelect";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { Button, ButtonLink, PageHeader, SortTh, StateMessage, Status, TableWrap, Td, type Tone } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";
import { Columns } from "@/components/ui/Columns";
import { hidden, orderBy, pageOf, trim } from "@/lib/rules/table";
import { Pages } from "@/components/ui/Pages";
import { BulkBar, PickAll } from "@/components/ui/Bulk";
import { Peek, PeekLink } from "@/components/ui/Peek";
import { SavedViews } from "@/components/ui/SavedViews";
import { Board } from "./Board";

export const generateMetadata = pageTitle("Tasks");
const TONE: Record<string, Tone> = { open: "info", in_progress: "info", blocked: "warn", done: "ok", cancelled: "neutral" };

export default async function Tasks({ searchParams }: { searchParams: Promise<{ filter?: string; view?: string; status?: string; q?: string; sort?: string; hide?: string | string[]; page?: string; at?: string; peek?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { module: "tasks", what: tr("tasks") }); if (denied) return denied;
  const { filter = "all", view = "list", status = "", q = "", sort = "", hide, page, peek, ok, err, ...sp } = await searchParams, at = placeOf(sp.at, true), pg = pageOf(page), may = ctx.has("edit", "tasks"), off = hidden(hide, ["branch", "assignee", "due", "priority"]);
  const order = orderBy(sort, { task: "lower(t.title)", branch: "b.name", assignee: "lower(coalesce(nullif(p.display_name,''), p.email))", due: "t.due_at", priority: "array_position(array['low','normal','high','urgent'], t.priority)", status: "array_position(array['open','in_progress','blocked','done','cancelled'], t.status)" }, "(t.status in ('done','cancelled')), t.due_at nulls last, t.created_at desc");
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; title: string; status: string; priority: string; due_at: string | null; branch: string | null; department: string | null; tz: string | null; assignee: string | null; mine: boolean }>(
    `select t.id, t.title, t.status, t.priority, t.due_at, b.name branch, dp.name department, b.timezone tz, coalesce(nullif(p.display_name,''), p.email) assignee, t.assignee_id = $2 mine
       from tasks t left join branches b on b.id = t.branch_id left join departments dp on dp.id = t.department_id left join profiles p on p.id = t.assignee_id
      where t.company_id = $1
        and ($3 = 'all' or ($3 = 'mine' and t.assignee_id = $2) or ($3 = 'overdue' and t.status in ('open','in_progress','blocked') and t.due_at < now()))
        and ($4 = '' or t.status = $4) and ($5 = '' or t.title ilike '%'||$5||'%')${inPlace("t.branch_id", 6, "t.department_id")}
      order by ${order}, t.id ${view === "board" ? "limit 300" : pg.sql}`, [ctx.companyId, ctx.user.id, filter, status, q, at]));
  const places = await asUser(ctx.user.id, (db) => placeOptions(db, ctx.companyId, true));
  const more = view !== "board" && trim(rows);
  const keep = new URLSearchParams({ ...(filter !== "all" && { filter }), ...(status && { status }), ...(q && { q }), ...(at && { at }), ...(sort && { sort }), ...(off.length > 0 && { hide: off.join(",") }) });
  const sortHref = (v: string) => { const u = new URLSearchParams(keep); u.set("sort", v); return `/tasks?${u}`; }, on = (c: string) => !off.includes(c), head = (k: string, l: string) => <SortTh k={k} sort={sort} href={sortHref}>{l}</SortTh>;
  const tab = (f: string, label: string) => <Link key={f} href={`/tasks?${new URLSearchParams({ filter: f, ...(at && { at }) })}`} aria-current={filter === f ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${filter === f ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{label}</Link>;
  const here = (id?: string) => { const u = new URLSearchParams(keep); if (pg.n > 1) u.set("page", String(pg.n)); if (id) u.set("peek", id); return `/tasks${u.size ? `?${u}` : ""}`; };
  const seen = view !== "board" && /^[0-9a-f-]{36}$/i.test(peek ?? "") ? await asUser(ctx.user.id, (db) => db.one<{ id: string; title: string; description: string; status: string; priority: string; due_at: string | null; tz: string | null; branch: string | null; assignee: string | null; department: string | null; notes: string; last: string | null }>(
    "select t.id, t.title, t.description, t.status, t.priority, t.due_at, b.timezone tz, b.name branch, (select name from departments where id = t.department_id) department, coalesce(nullif(p.display_name,''), p.email) assignee, (select count(*) from task_comments c where c.task_id = t.id) notes, (select c.body from task_comments c where c.task_id = t.id order by c.created_at desc limit 1) last from tasks t left join branches b on b.id = t.branch_id left join profiles p on p.id = t.assignee_id where t.id = $1 and t.company_id = $2", [peek, ctx.companyId])) : null;
  return (
    <>
      <PageHeader title={ctx.terms.task?.plural ?? tr("Tasks")} description={tr("Work assigned across the network. Deadlines show in each branch's own time zone.")}
        actions={<><ButtonLink href="/tasks/repeating">{tr("Repeating tasks")}</ButtonLink>{ctx.has("create", "tasks") && <ButtonLink href="/tasks/new" variant="primary">{tr("New task")}</ButtonLink>}</>} />
      <Flash ok={ok} err={err} />
      <SavedViews ctx={ctx} page="/tasks" query={keep.toString()} />
      <div className="mb-2 flex flex-wrap items-end gap-1.5">
        {tab("all", tr("All"))}{tab("mine", tr("Assigned to me"))}{tab("overdue", tr("Overdue"))}
        <form className="flex flex-wrap items-end gap-1 sm:ml-auto" role="search" aria-label={tr("Filter tasks")}><input type="hidden" name="filter" value={filter} />{sort && <input type="hidden" name="sort" value={sort} />}{off.length > 0 && <input type="hidden" name="hide" value={off.join(",")} />}{view === "board" && <input type="hidden" name="view" value="board" />}
          <div><label htmlFor="q" className="mb-0.5 block text-xs font-medium text-muted">{tr("Search")}</label><input id="q" name="q" defaultValue={q} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm" /></div>
          <div><label htmlFor="status" className="mb-0.5 block text-xs font-medium text-muted">{tr("Status")}</label><select id="status" name="status" defaultValue={status} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm"><option value="">{tr("Any")}</option>{Object.keys(TONE).map((s) => <option key={s} value={s}>{tr(titleCase(s))}</option>)}</select></div>
          <PlaceSelect groups={places} at={at} /><Button type="submit">{tr("Apply")}</Button></form>
      </div>
      <div className="mb-2 flex gap-1" role="group" aria-label={tr("Show as")}>{([["list", tr("List")], ["board", tr("Board")]] as const).map(([v, l]) => <Link key={v} href={`/tasks?${new URLSearchParams({ filter, ...(q && { q }), ...(status && { status }), ...(at && { at }), ...(v === "board" && { view: v }) })}`} aria-current={(view === "board" ? "board" : "list") === v ? "true" : undefined} className={`inline-flex min-h-touch items-center rounded-md px-1.5 text-sm ${(view === "board" ? "board" : "list") === v ? "bg-brand-soft font-medium" : "text-brand"}`}>{l}</Link>)}{view !== "board" && <Columns path="/tasks" keep={keep} all={[["branch", tr("Branch")], ["assignee", tr("Assignee")], ["due", tr("Due")], ["priority", tr("Priority")]]} off={off} />}</div>
      {rows.length > 0 && view === "board" ? <Board rows={rows} zone={ctx.company.timezone} canMove={ctx.has("edit", "tasks")} /> : rows.length === 0 ? <StateMessage title={filter === "all" && !q && !status && !at ? tr("No tasks yet") : tr("No tasks match")} actions={ctx.has("create", "tasks") ? <ButtonLink href="/tasks/new" variant="primary">{tr("Create a task")}</ButtonLink> : undefined}>{tr("Tasks track who does what by when, with comments and optional proof of completion.")}</StateMessage> : (
        <>{may && <BulkBar action="/tasks/bulk" back={here()} />}<TableWrap label={tr("Tasks")}><thead><tr>{may && <PickAll />}{head("task", tr("Task"))}{on("branch") && head("branch", tr("Branch"))}{on("assignee") && head("assignee", tr("Assignee"))}{on("due") && head("due", tr("Due"))}{on("priority") && head("priority", tr("Priority"))}{head("status", tr("Status"))}</tr></thead>
          <tbody>{rows.map((t) => {
            const overdue = t.due_at && new Date(t.due_at) < new Date() && !["done", "cancelled"].includes(t.status);
            return <tr key={t.id} className="hover:bg-canvas">{may && <Td><label className="inline-flex min-h-touch min-w-touch items-center justify-center"><input type="checkbox" form="bulk" name="id" value={t.id} /><span className="sr-only">{tr("Choose {0}", t.title)}</span></label></Td>}<Td><Link href={`/tasks/${t.id}`} className="font-medium text-brand">{t.title}</Link><PeekLink href={here(t.id)} name={t.title} /></Td>{on("branch") && <Td>{t.branch ?? tr("Company")}{t.department && <span className="block text-xs text-muted">{t.department}</span>}</Td>}{on("assignee") && <Td>{t.assignee ?? <span className="text-muted">{tr("Unassigned")}</span>}{t.mine && <span className="ml-1 text-xs text-muted">{tr("(you)")}</span>}</Td>}
              {on("due") && <Td>{fmtDateTime(t.due_at, t.tz ?? ctx.company.timezone)}{overdue && <> <Status tone="danger">{tr("Overdue")}</Status></>}</Td>}{on("priority") && <Td>{tr(titleCase(t.priority))}</Td>}<Td><Status tone={TONE[t.status] ?? "neutral"}>{tr(titleCase(t.status))}</Status></Td></tr>;
          })}</tbody></TableWrap><Pages path="/tasks" keep={keep} n={pg.n} shown={rows.length} more={more} /></>
      )}
      {seen && <Peek title={seen.title} close={here()} open={`/tasks/${seen.id}`} facts={[[tr("Status"), <Status key="s" tone={TONE[seen.status] ?? "neutral"}>{tr(titleCase(seen.status))}</Status>], [tr("Branch"), seen.branch ?? tr("Company")], ...(seen.department ? [[tr("Department"), seen.department] as [string, string]] : []), [tr("Assignee"), seen.assignee ?? tr("Unassigned")], [tr("Due"), fmtDateTime(seen.due_at, seen.tz ?? ctx.company.timezone)], [tr("Priority"), tr(titleCase(seen.priority))], [tr("Comments"), seen.notes]]}>
        <p className="whitespace-pre-wrap text-sm">{seen.description || tr("No details.")}</p>{seen.last && <p className="mt-2 border-t border-line pt-2 text-sm"><span className="block text-xs text-muted">{tr("Latest comment")}</span>{seen.last}</p>}</Peek>}
    </>
  );
}
