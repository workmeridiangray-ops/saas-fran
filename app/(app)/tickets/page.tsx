import { inPlace, placeOf, placeOptions } from "@/lib/data/place";
import { PlaceSelect } from "@/components/ui/PlaceSelect";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { STAGE } from "@/lib/rules/incident";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { saveSla } from "./actions";
import { Columns } from "@/components/ui/Columns";
import { hidden, orderBy, pageOf, trim } from "@/lib/rules/table";
import { Pages } from "@/components/ui/Pages";
import { BulkBar, PickAll } from "@/components/ui/Bulk";
import { Peek, PeekLink } from "@/components/ui/Peek";
import { SavedViews } from "@/components/ui/SavedViews";
import { Alert, Button, ButtonLink, PageHeader, SortTh, StateMessage, Status, TableWrap, Td, type Tone } from "@/components/ui";
import { fmtDate, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Tickets");
const TONE: Record<string, Tone> = { open: "info", in_progress: "info", resolved: "ok", closed: "neutral" };

export default async function Tickets({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string; q?: string; tab?: string; sort?: string; hide?: string | string[]; page?: string; at?: string; peek?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { module: "tickets", what: tr("tickets") }); if (denied) return denied;
  const { kind = "", status = "", q = "", tab = "list", sort = "", hide, page, peek, ok, err, ...sp } = await searchParams, at = placeOf(sp.at, true), pg = pageOf(page), may = ctx.has("edit", "tickets"), off = hidden(hide, ["type", "branch", "assignee", "priority", "due"]);
  if (tab === "sla") {
    const pol = await asUser(ctx.user.id, (db) => db.q<{ priority: string; resolve_hours: number }>("select priority, resolve_hours from sla_policies where company_id = $1", [ctx.companyId]));
    const defaults: Record<string, number> = { urgent: 4, high: 24, normal: 72, low: 168 };
    return (<>
      <PageHeader title={tr("Response deadlines")} description={tr("How long each priority has before it counts as late. Late tickets escalate: first to people who manage tickets, a day later to the owners.")} actions={<Link href="/tickets" className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Back to tickets")}</Link>} />
      <Flash ok={ok} err={err} />
      <FormCard title={tr("Hours to resolve")}>{ctx.has("configure", "tickets") ? <form action={saveSla} className="space-y-2">{["urgent", "high", "normal", "low"].map((p) => <Field key={p} label={tr(titleCase(p))} name={`h:${p}`} type="number" min={1} defaultValue={String(pol.find((x) => x.priority === p)?.resolve_hours ?? "")} hint={tr("Leave blank for the default of {0} hours.", defaults[p])} />)}<SubmitButton>{tr("Save deadlines")}</SubmitButton></form> : <p className="text-sm text-muted">{tr("Only people who configure tickets can change these.")}</p>}</FormCard>
    </>);
  }
  const order = orderBy(sort, { ticket: "lower(t.title)", type: "t.kind", branch: "b.name", assignee: "lower(coalesce(nullif(p.display_name,''), p.email))", priority: "array_position(array['low','normal','high','urgent'], t.priority)", due: "t.due_at", status: "array_position(array['open','in_progress','resolved','closed'], t.status)" }, "(t.status in ('resolved','closed')), array_position(array['urgent','high','normal','low'], t.priority), t.created_at desc");
  const keep = new URLSearchParams({ ...(kind && { kind }), ...(status && { status }), ...(q && { q }), ...(at && { at }), ...(sort && { sort }), ...(off.length > 0 && { hide: off.join(",") }) });
  const sortHref = (v: string) => { const u = new URLSearchParams(keep); u.set("sort", v); return `/tickets?${u}`; }, on = (c: string) => !off.includes(c), head = (k: string, l: string) => <SortTh k={k} sort={sort} href={sortHref}>{l}</SortTh>;
  const live = await asUser(ctx.user.id, (db) => db.q<{ ticket_id: string; title: string; stage: string; declared_at: string }>("select ticket_id, title, stage, declared_at from major_incidents where company_id = $1 and stage <> 'over' order by declared_at desc", [ctx.companyId]));
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; number: string; title: string; kind: string; status: string; priority: string; branch: string | null; department: string | null; created_at: string; assignee: string | null; due_at: string | null; escalation_level: number }>(
    `select t.id, t.number, t.title, t.kind, t.status, t.priority, b.name branch, (select name from departments where id = t.department_id) department, t.created_at, t.due_at, t.escalation_level, coalesce(nullif(p.display_name,''), p.email) assignee from tickets t left join branches b on b.id = t.branch_id left join profiles p on p.id = t.assignee_id
      where t.company_id = $1 and ($2 = '' or t.kind = $2) and ($3 = '' or t.status = $3) and ($4 = '' or t.title ilike '%'||$4||'%' or t.number ilike '%'||$4||'%')${inPlace("t.branch_id", 5, "t.department_id")}
      order by ${order}, t.id ${pg.sql}`, [ctx.companyId, kind, status, q, at]));
  const places = await asUser(ctx.user.id, (db) => placeOptions(db, ctx.companyId, true));
  const more = trim(rows), here = (id?: string) => { const u = new URLSearchParams(keep); if (pg.n > 1) u.set("page", String(pg.n)); if (id) u.set("peek", id); return `/tickets${u.size ? `?${u}` : ""}`; };
  const seen = /^[0-9a-f-]{36}$/i.test(peek ?? "") ? await asUser(ctx.user.id, (db) => db.one<{ id: string; number: string; title: string; body: string; status: string; priority: string; kind: string; due_at: string | null; branch: string | null; department: string | null; assignee: string | null; resolution: string | null; notes: string; last: string | null }>(
    "select t.id, t.number, t.title, t.body, t.status, t.priority, t.kind, t.due_at, b.name branch, (select name from departments where id = t.department_id) department, coalesce(nullif(p.display_name,''), p.email) assignee, t.resolution, (select count(*) from ticket_comments c where c.ticket_id = t.id) notes, (select c.body from ticket_comments c where c.ticket_id = t.id order by c.created_at desc limit 1) last from tickets t left join branches b on b.id = t.branch_id left join profiles p on p.id = t.assignee_id where t.id = $1 and t.company_id = $2", [peek, ctx.companyId])) : null;
  return (
    <>
      <PageHeader title={ctx.terms.ticket?.plural ?? tr("Tickets")} description={tr("Internal requests, customer complaints and incidents, kept separate by type.")} actions={<><ButtonLink href="/tickets/incidents">{tr("Major incidents")}</ButtonLink>{ctx.has("configure", "tickets") && <ButtonLink href="/tickets/categories">{tr("Categories")}</ButtonLink>}{ctx.has("configure", "tickets") && <ButtonLink href="/tickets?tab=sla">{tr("Deadlines")}</ButtonLink>}{ctx.has("create", "tickets") && <ButtonLink href="/tickets/new" variant="primary">{tr("Raise a ticket")}</ButtonLink>}</>} />
      <Flash ok={ok} err={err} />
      {live.length > 0 && <div className="mb-2 max-w-prose"><Alert tone="danger" title={tr("Major incidents now")}><ul>{live.map((m) => <li key={m.ticket_id}><Link className="inline-flex min-h-touch items-center font-medium text-brand underline" href={`/tickets/incidents/${m.ticket_id}`}>{m.title}</Link> · {tr(STAGE[m.stage]!)}</li>)}</ul></Alert></div>}
      <SavedViews ctx={ctx} page="/tickets" query={keep.toString()} />
      <form className="mb-2 flex flex-wrap items-end gap-1.5" role="search" aria-label={tr("Filter tickets")}>{sort && <input type="hidden" name="sort" value={sort} />}{off.length > 0 && <input type="hidden" name="hide" value={off.join(",")} />}
        <div><label htmlFor="q" className="mb-0.5 block text-xs font-medium text-muted">{tr("Search")}</label><input id="q" name="q" defaultValue={q} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm" /></div>
        <div><label htmlFor="kind" className="mb-0.5 block text-xs font-medium text-muted">{tr("Type")}</label><select id="kind" name="kind" defaultValue={kind} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm"><option value="">{tr("All types")}</option>{["internal", "customer_complaint", "incident"].map((k) => <option key={k} value={k}>{tr(titleCase(k))}</option>)}</select></div>
        <div><label htmlFor="status" className="mb-0.5 block text-xs font-medium text-muted">{tr("Status")}</label><select id="status" name="status" defaultValue={status} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm"><option value="">{tr("Any")}</option>{Object.keys(TONE).map((k) => <option key={k} value={k}>{tr(titleCase(k))}</option>)}</select></div>
        <PlaceSelect groups={places} at={at} /><Button type="submit">{tr("Apply")}</Button>{(q || kind || status || at) && <Link href="/tickets" className="min-h-touch content-center text-sm font-medium text-brand">{tr("Clear filters")}</Link>}</form>
      {rows.length > 0 && <div className="mb-2"><Columns path="/tickets" keep={keep} all={[["type", tr("Type")], ["branch", tr("Branch")], ["assignee", tr("Assignee")], ["priority", tr("Priority")], ["due", tr("Due")]]} off={off} /></div>}
      {rows.length === 0 ? <StateMessage title={q || kind || status || at ? tr("No tickets match") : tr("No tickets yet")} actions={<ButtonLink href="/tickets/new" variant="primary">{tr("Raise a ticket")}</ButtonLink>}>{tr("Raise a ticket for equipment failures, purchasing queries, complaints or safety incidents.")}</StateMessage> : (
        <>{may && <BulkBar action="/tickets/bulk" back={here()} />}<TableWrap label={tr("Tickets")}><thead><tr>{may && <PickAll />}{head("ticket", tr("Ticket"))}{on("type") && head("type", tr("Type"))}{on("branch") && head("branch", tr("Branch"))}{on("assignee") && head("assignee", tr("Assignee"))}{on("priority") && head("priority", tr("Priority"))}{on("due") && head("due", tr("Due"))}{head("status", tr("Status"))}</tr></thead>
          <tbody>{rows.map((t) => <tr key={t.id}>{may && <Td><label className="inline-flex min-h-touch min-w-touch items-center justify-center"><input type="checkbox" form="bulk" name="id" value={t.id} /><span className="sr-only">{tr("Choose {0}", t.title)}</span></label></Td>}<Td><Link className="font-medium text-brand" href={`/tickets/${t.id}`}>{t.title}</Link><PeekLink href={here(t.id)} name={t.title} /><span className="block text-xs text-muted">{t.number}</span></Td>{on("type") && <Td>{tr(titleCase(t.kind))}</Td>}{on("branch") && <Td>{t.branch ?? "—"}{t.department && <span className="block text-xs text-muted">{t.department}</span>}</Td>}{on("assignee") && <Td>{t.assignee ?? tr("Unassigned")}</Td>}{on("priority") && <Td>{tr(titleCase(t.priority))}</Td>}{on("due") && <Td>{t.due_at ? fmtDate(t.due_at, ctx.company.timezone) : "—"}</Td>}<Td><Status tone={TONE[t.status] ?? "neutral"}>{tr(titleCase(t.status))}</Status>{["open", "in_progress"].includes(t.status) && t.due_at && new Date(t.due_at) < new Date() && <> <Status tone={t.escalation_level >= 2 ? "danger" : "warn"}>{t.escalation_level >= 2 ? tr("Escalated to owners") : t.escalation_level === 1 ? tr("Late, escalated") : tr("Late")}</Status></>}</Td></tr>)}</tbody></TableWrap></>)}
      {seen && <Peek title={seen.title} close={here()} open={`/tickets/${seen.id}`} facts={[[tr("Number"), seen.number], [tr("Status"), <Status key="s" tone={TONE[seen.status] ?? "neutral"}>{tr(titleCase(seen.status))}</Status>], [tr("Type"), tr(titleCase(seen.kind))], [tr("Branch"), seen.branch ?? "—"], ...(seen.department ? [[tr("Department"), seen.department] as [string, string]] : []), [tr("Assignee"), seen.assignee ?? tr("Unassigned")], [tr("Priority"), tr(titleCase(seen.priority))], [tr("Due"), seen.due_at ? fmtDate(seen.due_at, ctx.company.timezone) : "—"], [tr("Comments"), seen.notes]]}>
        <p className="whitespace-pre-wrap text-sm">{seen.body || tr("No details.")}</p>{(seen.resolution || seen.last) && <p className="mt-2 border-t border-line pt-2 text-sm"><span className="block text-xs text-muted">{seen.resolution ? tr("Resolution") : tr("Latest comment")}</span>{seen.resolution || seen.last}</p>}</Peek>}
      <Pages path="/tickets" keep={keep} n={pg.n} shown={rows.length} more={more} />
    </>
  );
}
