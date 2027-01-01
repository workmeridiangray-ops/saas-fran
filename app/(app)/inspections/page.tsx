import { inPlace, placeOf, placeOptions } from "@/lib/data/place";
import { PlaceSelect } from "@/components/ui/PlaceSelect";
import { SavedViews } from "@/components/ui/SavedViews";
import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { pauseRepeat, repeatInspection, resumeRepeat } from "./actions";
import { branchOptions, memberOptions } from "@/lib/data/pickers";
import { FormCard, Field, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Button, ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, titleCase, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Inspections");
const SEV: Record<string, Tone> = { minor: "neutral", major: "warn", critical: "danger" };
const FST: Record<string, Tone> = { open: "danger", fixed_pending_verification: "warn", verified: "ok", reopened: "danger" };

export default async function Inspections({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; at?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "inspections", { module: "inspections", what: tr("inspections") }); if (denied) return denied;
  const { tab = "inspections", page, ok, err, ...sp } = await searchParams, pg = pageOf(page), at = placeOf(sp.at), keep = new URLSearchParams({ ...(tab !== "inspections" && { tab }), ...(at && { at }) });
  const EVERY: Record<string, string> = { week: tr("Every week"), month: tr("Every month"), quarter: tr("Every 3 months"), half: tr("Every 6 months"), year: tr("Every year") }, canPlan = ctx.has("create", "inspections"), canEdit = ctx.has("edit", "inspections");
  const d = await asUser(ctx.user.id, async (db) => ({
    places: await placeOptions(db, ctx.companyId),
    build: tab === "templates" && (await db.one<{ may: boolean }>("select app.has_perm($1, 'inspections', 'edit') and app.has_perm($1, 'inspections', 'create') may", [ctx.companyId]))!.may,
    repeats: tab === "repeating" ? await db.q<{ id: string; branch: string; template: string; inspector: string | null; every: string; next_on: string; notice_days: number; active: boolean }>("select s.id, b.name branch, t.name template, p.name inspector, s.every, s.next_on::text, s.notice_days, s.active from inspection_schedules s join branches b on b.id = s.branch_id join inspection_templates t on t.id = s.template_id left join public.company_people($1) p on p.user_id = s.inspector_id where s.company_id = $1 order by s.active desc, s.next_on, b.name limit 500", [ctx.companyId]) : [],
    pick: tab === "repeating" && canPlan ? { branches: await branchOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId), forms: await db.q<{ id: string; name: string }>("select id, name from inspection_templates where company_id = $1 and status = 'active' order by name", [ctx.companyId]) } : null,
    ins: tab === "inspections" ? await db.q<{ id: string; branch: string; template: string; scheduled_for: string; status: string; score: string | null; critical_failed: boolean; set_aside: boolean; inspector: string | null }>(`select i.id, b.name branch, t.name template, i.scheduled_for, i.status, i.score, i.critical_failed, i.set_aside, coalesce(nullif(p.display_name,''), p.email) inspector from inspections i join branches b on b.id = i.branch_id join inspection_templates t on t.id = i.template_id left join profiles p on p.id = i.inspector_id where i.company_id = $1${inPlace("i.branch_id", 2)} order by (i.status = 'scheduled') desc, i.scheduled_for desc, i.id ${pg.sql}`, [ctx.companyId, at]) : [],
    templates: tab === "templates" ? await db.q<{ id: string; name: string; items: unknown[] }>("select id, name, items from inspection_templates where company_id = $1 and status = 'active' order by name", [ctx.companyId]) : [],
    findings: tab === "findings" ? await db.q<{ id: string; text: string; severity: string; status: string; branch: string; created_at: string }>(`select f.id, f.text, f.severity, f.status, b.name branch, f.created_at from findings f join branches b on b.id = f.branch_id where f.company_id = $1${inPlace("f.branch_id", 2)} order by (f.status = 'verified'), f.created_at desc, f.id ${pg.sql}`, [ctx.companyId, at]) : [],
    actions: tab === "actions" ? await db.q<{ id: string; finding_id: string; description: string; status: string; due_at: string; assignee: string | null; branch: string; mine: boolean }>(`select a.id, a.finding_id, a.description, a.status, a.due_at, b.name branch, coalesce(nullif(p.display_name,''), p.email) assignee, a.assignee_id = $2 mine from corrective_actions a join branches b on b.id = a.branch_id left join profiles p on p.id = a.assignee_id where a.company_id = $1${inPlace("a.branch_id", 3)} order by (a.status = 'verified'), a.due_at, a.id ${pg.sql}`, [ctx.companyId, ctx.user.id, at]) : [],
  }));
  const more = trim(d.ins, d.findings, d.actions);
  const tabLink = (k: string, l: string) => <Link key={k} href={`/inspections?${new URLSearchParams({ tab: k, ...(at && { at }) })}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  return (
    <>
      <PageHeader title={tr("Inspections")} description={tr("Scheduled audits with weighted scoring, findings and verified corrections.")}
        actions={<>{/* a full page load, so the offline page and its service worker start on their own */}<a href="/offline" className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-sunken">{tr("Work offline")}</a>{ctx.has("create", "inspections") && <ButtonLink href="/inspections/new" variant="primary">{tr("Schedule inspection")}</ButtonLink>}</>} />
      <Flash ok={ok} err={err} />
      <div className="mb-2 flex flex-wrap gap-1">{tabLink("inspections", tr("Inspections"))}{tabLink("findings", tr("Findings"))}{tabLink("actions", tr("Corrective actions"))}{tabLink("repeating", tr("Repeating"))}{tabLink("templates", tr("Templates"))}</div>
      {["inspections", "findings", "actions"].includes(tab) && <><SavedViews ctx={ctx} page="/inspections" query={keep.toString()} />{d.places.length > 0 && <form role="search" aria-label={tr("Filter inspections")} className="mb-2 flex flex-wrap items-end gap-1.5"><input type="hidden" name="tab" value={tab} /><PlaceSelect groups={d.places} at={at} /><Button type="submit">{tr("Apply")}</Button></form>}</>}
      {tab === "inspections" && (d.ins.length === 0 ? <StateMessage title={tr("No inspections yet")} actions={ctx.has("create", "inspections") ? <ButtonLink href="/inspections/new" variant="primary">{tr("Schedule one")}</ButtonLink> : undefined}>{tr("A starter template, “General branch inspection”, is ready to use. Schedule it for a branch and assign an inspector.")}</StateMessage> : (
        <TableWrap label={tr("Inspections")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Template")}</Th><Th>{tr("Date")}</Th><Th>{tr("Inspector")}</Th><Th num>{tr("Score")}</Th><Th>{tr("Status")}</Th></tr></thead>
          <tbody>{d.ins.map((i) => <tr key={i.id}><Td><Link className="font-medium text-brand" href={`/inspections/${i.id}`}>{i.branch}</Link></Td><Td>{i.template}</Td><Td>{fmtDate(i.scheduled_for)}</Td><Td>{i.inspector ?? "—"}</Td>
            <Td num>{i.score === null ? "—" : `${Number(i.score)}%`}{i.critical_failed && <span className="block text-xs text-danger">{tr("Critical failure")}</span>}{i.set_aside && <span className="block text-xs text-muted">{tr("Set aside")}</span>}</Td><Td><Status tone={i.status === "completed" ? "ok" : "info"}>{tr(titleCase(i.status))}</Status></Td></tr>)}</tbody></TableWrap>))}
      {tab === "findings" && (d.findings.length === 0 ? <StateMessage title={tr("No findings")}>{tr("Failed inspection items appear here and must be fixed and independently verified.")}</StateMessage> : (
        <TableWrap label={tr("Findings")}><thead><tr><Th>{tr("Finding")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Severity")}</Th><Th>{tr("Raised")}</Th><Th>{tr("Status")}</Th></tr></thead>
          <tbody>{d.findings.map((f) => <tr key={f.id}><Td><Link className="font-medium text-brand" href={`/inspections/findings/${f.id}`}>{f.text}</Link></Td><Td>{f.branch}</Td><Td><Status tone={SEV[f.severity]!}>{tr(titleCase(f.severity))}</Status></Td><Td>{fmtDate(f.created_at, ctx.company.timezone)}</Td><Td><Status tone={FST[f.status] ?? "neutral"}>{tr(titleCase(f.status))}</Status></Td></tr>)}</tbody></TableWrap>))}
      {tab === "actions" && (d.actions.length === 0 ? <StateMessage title={tr("No corrective actions")}>{tr("Assign a corrective action from a finding.")}</StateMessage> : (
        <TableWrap label={tr("Corrective actions")}><thead><tr><Th>{tr("Action")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Assignee")}</Th><Th>{tr("Due")}</Th><Th>{tr("Status")}</Th></tr></thead>
          <tbody>{d.actions.map((a) => { const late = a.status === "open" && new Date(a.due_at) < new Date(new Date().toDateString()); return <tr key={a.id}><Td><Link className="font-medium text-brand" href={`/inspections/findings/${a.finding_id}`}>{a.description}</Link></Td><Td>{a.branch}</Td><Td>{a.assignee ?? "—"}{a.mine && tr(" (you)")}</Td><Td>{fmtDate(a.due_at)}{late && <> <Status tone="danger">{tr("Overdue")}</Status></>}</Td><Td><Status tone={a.status === "verified" ? "ok" : a.status === "done" ? "warn" : "info"}>{a.status === "done" ? tr("Awaiting verification") : tr(titleCase(a.status))}</Status></Td></tr>; })}</tbody></TableWrap>))}
      {tab === "templates" && <>{d.build && <div className="mb-2"><ButtonLink href="/inspections/forms/new" variant="primary">{tr("New template")}</ButtonLink></div>}
        {d.templates.length === 0 ? <StateMessage title={tr("No templates yet")}>{tr("Write the questions an inspector answers on a visit.")}</StateMessage> : <TableWrap label={tr("Templates")}><thead><tr><Th>{tr("Template")}</Th><Th num>{tr("Questions")}</Th></tr></thead><tbody>{d.templates.map((t) => <tr key={t.id}><Td><Link className="font-medium text-brand" href={`/inspections/forms/${t.id}`}>{t.name}</Link></Td><Td num>{t.items.length}</Td></tr>)}</tbody></TableWrap>}</>}
      {tab === "repeating" && <div className="space-y-3">
        {d.repeats.length === 0 ? <StateMessage title={tr("No inspection repeats yet")}>{tr("Set a visit once, such as a food safety check every 3 months, and it's planned and given to the inspector ahead of each one.")}</StateMessage> : <TableWrap label={tr("Repeating inspections")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Template")}</Th><Th>{tr("Repeats")}</Th><Th>{tr("Next")}</Th><Th>{tr("Inspector")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Actions")}</span></Th></tr></thead>
          <tbody>{d.repeats.map((r) => <tr key={r.id}><Td className="font-medium">{r.branch}</Td><Td>{r.template}</Td><Td>{EVERY[r.every]}</Td><Td>{r.active ? fmtDate(r.next_on) : "—"}</Td><Td>{r.inspector ?? "—"}</Td><Td><Status tone={r.active ? "ok" : "neutral"}>{r.active ? tr("Active") : tr("Paused")}</Status></Td>
            <Td>{canEdit && <form action={r.active ? pauseRepeat : resumeRepeat}><input type="hidden" name="id" value={r.id} /><SubmitButton variant="secondary" pending="…">{r.active ? tr("Pause") : tr("Start again")}<span className="sr-only"> {r.template}, {r.branch}</span></SubmitButton></form>}</Td></tr>)}</tbody></TableWrap>}
        {d.pick && d.pick.forms.length > 0 && d.pick.branches.length > 0 && <FormCard title={tr("Add a repeating inspection")}><form action={repeatInspection} className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Template")} name="template_id" options={d.pick.forms.map((x) => ({ value: x.id, label: x.name }))} /><Select label={tr("Inspector")} name="inspector_id" defaultValue={ctx.user.id} options={d.pick.people.map((x) => ({ value: x.user_id, label: x.name }))} />
            <Select label={tr("Repeats")} name="every" defaultValue="quarter" options={Object.entries(EVERY).map(([value, label]) => ({ value, label }))} /><Field label={tr("First visit")} name="start_on" type="date" required min={todayIn(ctx.company.timezone)} defaultValue={todayIn(ctx.company.timezone)} />
            <Field label={tr("Plan it this many days ahead")} name="notice_days" type="number" min={0} max={60} required defaultValue="7" /></div>
          <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Branches")}</legend><div className="grid sm:grid-cols-2">{d.pick.branches.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="branch_ids" value={b.id} />{b.name}</label>)}</div></fieldset>
          <SubmitButton>{tr("Save repeating inspection")}</SubmitButton></form></FormCard>}</div>}
      {["inspections", "findings", "actions"].includes(tab) && <Pages path="/inspections" keep={keep} n={pg.n} shown={d.ins.length + d.findings.length + d.actions.length} more={more} />}
    </>
  );
}
