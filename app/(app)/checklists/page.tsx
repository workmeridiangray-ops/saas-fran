import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { approveRun, rejectRun } from "./actions";
import { Field } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, fmtDateTime, titleCase, weekday } from "@/lib/format";
import type { ChecklistItem } from "@/lib/rules/checklist";
import { KIND } from "./kinds";

export const generateMetadata = pageTitle("Checklists");
const TONE: Record<string, Tone> = { none: "neutral", draft: "info", submitted: "warn", approved: "ok", rejected: "danger" };

export default async function Checklists({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { module: "tasks", what: tr("checklists") }); if (denied) return denied;
  const { tab = "today", ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    // What is owed today, plus anything already started today on a version that has since been replaced.
    today: await db.q<{ branch_id: string; branch: string; template_id: string; template: string; kind: string; status: string | null; note: string | null }>(
      `select b.id branch_id, b.name branch, t.id template_id, t.name template, t.kind, r.status, r.review_note note
         from branches b join checklist_templates t on t.company_id = b.company_id
         left join checklist_runs r on r.branch_id = b.id and r.template_id = t.id and r.run_date = (now() at time zone b.timezone)::date
        where b.company_id = $1 and b.status = 'active' and (r.id is not null or exists (select 1 from public.checklists_due($1, current_date - 1, current_date + 1) x where x.branch_id = b.id and x.template_id = t.id and x.day = (now() at time zone b.timezone)::date))
        order by b.name, t.kind, t.name`, [ctx.companyId]),
    review: await db.q<{ id: string; branch: string; template: string; items: ChecklistItem[]; submitted_at: string; submitter: string | null; run_date: string; answers: Record<string, string> }>(
      `select r.id, b.name branch, t.name template, t.items, r.submitted_at, r.run_date, r.answers, coalesce(nullif(p.display_name,''), p.email) submitter
         from checklist_runs r join branches b on b.id = r.branch_id join checklist_templates t on t.id = r.template_id left join profiles p on p.id = r.submitted_by
        where r.company_id = $1 and r.status = 'submitted' order by r.submitted_at`, [ctx.companyId]),
    missed: tab === "missed" ? await db.q<{ branch: string; template: string; day: string; started: boolean }>(
      `select b.name branch, t.name template, x.day::text, r.id is not null started from public.checklists_due($1, current_date - 8, current_date) x join branches b on b.id = x.branch_id join checklist_templates t on t.id = x.template_id
         left join checklist_runs r on r.branch_id = x.branch_id and r.template_id = x.template_id and r.run_date = x.day
        where x.day between (now() at time zone b.timezone)::date - 7 and (now() at time zone b.timezone)::date - 1 and coalesce(r.status, 'draft') = 'draft' order by x.day desc, b.name, t.name limit 300`, [ctx.companyId]) : [],
    forms: tab === "forms" ? await db.q<{ id: string; name: string; kind: string; items: ChecklistItem[]; days: number[]; branch_ids: string[] }>("select id, name, kind, items, days, branch_ids from checklist_templates where company_id = $1 and status = 'active' order by kind desc, name", [ctx.companyId]) : [],
    build: (await db.one<{ may: boolean }>("select app.has_perm($1, 'tasks', 'edit') and app.has_perm($1, 'tasks', 'create') may", [ctx.companyId]))!.may,
  }));
  const canReview = ctx.has("edit", "tasks") && ctx.has("assign", "tasks");
  const tabLink = (k: string, label: string) => <Link key={k} href={`/checklists?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{label}</Link>;
  return (
    <>
      <PageHeader title={tr("Checklists")} description={tr("Your daily checks, per branch, per day in the branch's own time zone.")} />
      <Flash ok={ok} err={err} />
      <div className="mb-2 flex flex-wrap gap-1">{tabLink("today", tr("Today"))}{canReview && tabLink("review", tr("To review ({0})", d.review.length))}{tabLink("missed", tr("Missed"))}{tabLink("forms", tr("Our checklists"))}</div>
      {tab === "review" && canReview ? (
        d.review.length === 0 ? <StateMessage title={tr("Nothing to review")}>{tr("Submitted checklists appear here for approval.")}</StateMessage> : (
          <div className="space-y-2">{d.review.map((r) => (
            <Panel key={r.id} title={`${r.template} · ${r.branch}`}>
              <p className="text-sm text-muted">{tr("Submitted by {0} · {1}", r.submitter ?? "—", fmtDateTime(r.submitted_at, ctx.company.timezone))}</p>
              <ul className="my-1 text-sm">{r.items.map((i) => { const v = r.answers[i.id]; return <li key={i.id} className="flex flex-wrap items-center gap-1 py-0.5"><Status tone={v === "done" ? "ok" : v === "issue" ? "danger" : "neutral"}>{v === "done" ? tr("Done") : v === "issue" ? tr("Issue") : v === "na" ? tr("Not applicable") : tr("Left blank")}</Status><span>{i.text}{r.answers[`${i.id}:note`] && <span className="text-muted"> · {r.answers[`${i.id}:note`]}</span>}</span></li>; })}</ul>
              <form className="flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={r.id} />
                <div className="min-w-[14rem] flex-1"><Field label={tr("Note (required to send back)")} name="note" /></div>
                <button formAction={approveRun} className="inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Approve")}</button>
                <button formAction={rejectRun} className="inline-flex min-h-touch items-center rounded-md border border-danger px-3 text-sm font-medium text-danger">{tr("Send back")}</button></form>
            </Panel>))}</div>)
      ) : tab === "missed" ? (
        d.missed.length === 0 ? <StateMessage title={tr("Nothing was missed")}>{tr("Every checklist due in the last 7 days was sent in.")}</StateMessage> : (
          <><p className="mb-1.5 text-sm text-muted">{tr("Due in the last 7 days and never sent in. Days a branch is closed don't count.")}</p><TableWrap label={tr("Missed checklists")}><thead><tr><Th>{tr("Day")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Checklist")}</Th><Th>{tr("Status")}</Th></tr></thead>
            <tbody>{d.missed.map((m, i) => <tr key={i}><Td>{fmtDate(m.day)}</Td><Td className="font-medium">{m.branch}</Td><Td>{m.template}</Td><Td><Status tone={m.started ? "warn" : "danger"}>{m.started ? tr("Started, not sent") : tr("Not started")}</Status></Td></tr>)}</tbody></TableWrap></>)
      ) : tab === "forms" ? (
        <>{d.build && <div className="mb-2 flex flex-wrap gap-1"><ButtonLink href="/checklists/forms/new" variant="primary">{tr("New checklist")}</ButtonLink></div>}
          {d.forms.length === 0 ? <StateMessage title={tr("No checklists yet")}>{tr("Write the questions your branches answer each day.")}</StateMessage> : <TableWrap label={tr("Our checklists")}><thead><tr><Th>{tr("Checklist")}</Th><Th>{tr("When")}</Th><Th>{tr("Branches")}</Th><Th num>{tr("Questions")}</Th></tr></thead>
            <tbody>{d.forms.map((f) => <tr key={f.id}><Td><Link className="font-medium text-brand" href={`/checklists/forms/${f.id}`}>{f.name}</Link><span className="block text-xs text-muted">{KIND()[f.kind]}</span></Td><Td>{f.days.length === 7 ? tr("Every day") : f.days.map(weekday).join(", ")}</Td><Td>{f.branch_ids.length ? f.branch_ids.length === 1 ? tr("1 branch") : tr("{0} branches", f.branch_ids.length) : tr("All branches")}</Td><Td num>{f.items.length}</Td></tr>)}</tbody></TableWrap>}</>
      ) : d.today.length === 0 ? <StateMessage title={tr("No checklists to show")}>{tr("Nothing is due today. Checklists appear on the days they are set for, once you have an active branch.")}</StateMessage> : (
        <TableWrap label={tr("Today's checklists")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Checklist")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Open¦do")}</span></Th></tr></thead>
          <tbody>{d.today.map((r) => { const s = r.status ?? "none"; return (
            <tr key={r.branch_id + r.template_id}><Td className="font-medium">{r.branch}</Td><Td>{r.template}</Td>
              <Td><Status tone={TONE[s]!}>{s === "none" ? tr("Not started") : s === "rejected" ? tr("Sent back") : tr(titleCase(s))}</Status>{r.note && s === "rejected" && <span className="block text-xs text-muted">{r.note}</span>}</Td>
              <Td><Link className="text-sm font-medium text-brand" href={`/checklists/${r.branch_id}/${r.template_id}`}>{s === "none" ? tr("Start") : s === "draft" || s === "rejected" ? tr("Continue") : tr("View")}</Link></Td></tr>); })}</tbody></TableWrap>
      )}
    </>
  );
}
