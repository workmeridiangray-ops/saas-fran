import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { addSchedule, removeSchedule } from "./actions";
import { deleteCustomReport } from "./custom-actions";
import { DATASETS } from "@/lib/rules/report-builder";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { REPORTS, REPORT_LABEL, isCustomKind } from "@/lib/reports";
import { fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Reports & exports");
const EXPORTS = [
  ["branches", "Branches", "branches", "branches"], ["tasks", "Tasks", "tasks", "tasks"], ["inspections", "Inspections", "inspections", "inspections"], ["findings", "Findings", "inspections", "inspections"],
  ["purchasing", "Requisitions", "purchasing", "purchasing"], ["tickets", "Tickets", "tickets", "tickets"], ["training", "Training completion", "training", "training"], ["statements", "Royalty statements", "royalties", "royalties"],
] as const;

export default async function Reports({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const { ok, err } = await searchParams; const denied = guard(ctx, "reports", { what: tr("reports") }); if (denied) return denied;
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string; status: string; open_tasks: string; overdue_tasks: string; score: string | null; open_findings: string; open_tickets: string }>(
    `select b.id, b.name, b.status,
       (select count(*) from tasks t where t.branch_id = b.id and t.status in ('open','in_progress','blocked')) open_tasks,
       (select count(*) from tasks t where t.branch_id = b.id and t.status in ('open','in_progress','blocked') and t.due_at < now()) overdue_tasks,
       (select round(avg(score)) from inspections i where i.branch_id = b.id and i.status = 'completed' and not i.set_aside and i.completed_at > now() - interval '90 days') score,
       (select count(*) from findings f where f.branch_id = b.id and f.status <> 'verified') open_findings,
       (select count(*) from tickets k where k.branch_id = b.id and k.status in ('open','in_progress')) open_tickets
     from branches b where b.company_id = $1 and b.status <> 'closed' order by b.name`, [ctx.companyId]));
  const mine = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string; dataset: string; columns: string[]; grouped: boolean }>("select id, name, dataset, columns, grouping is not null grouped from custom_reports where company_id = $1 order by name", [ctx.companyId]));
  const about = (k: string) => DATASETS[k] ?? { label: ctx.recordTypes.find((t) => `record:${t.slug}` === k)?.plural ?? tr("Archived record type"), resource: "records" as const };
  const hist = await asUser(ctx.user.id, async (db) => ({
    schedules: await db.q<{ id: string; kind: string; frequency: string; weekday: number | null; recipients: string[]; active: boolean; last_run_at: string | null }>("select id, kind, frequency, weekday, recipients, active, last_run_at from report_schedules where company_id = $1 order by created_at", [ctx.companyId]),
    runs: await db.q<{ id: string; kind: string; trigger: string; row_count: number; status: string; detail: string | null; at: string; who: string | null }>("select r.id, r.kind, r.trigger, r.row_count, r.status, r.detail, r.at, coalesce(nullif(p.display_name,''), p.email) who from report_runs r left join profiles p on p.id = r.run_by where r.company_id = $1 order by r.id desc limit 25", [ctx.companyId]),
  }));
  const canSchedule = ctx.has("create", "reports"); const myKinds = [...Object.entries(REPORTS).filter(([, d]) => ctx.has(d.action as "export", d.resource as "reports")).map(([k]) => ({ value: k, label: tr(REPORT_LABEL[k]) ?? tr(k) })),
    ...mine.filter((m) => ctx.has("export", about(m.dataset).resource)).map((m) => ({ value: `custom:${m.id}`, label: tr("{0} (custom)", m.name) }))];
  const kindLabel = (k: string) => myKinds.find((o) => o.value === k)?.label ?? REPORT_LABEL[k] ?? (k.startsWith("custom:") ? (isCustomKind(k) ? tr("Custom report (removed)") : `${k.slice(7)} (custom)`) : k);
  const days = [tr("Sunday"), tr("Monday"), tr("Tuesday"), tr("Wednesday"), tr("Thursday"), tr("Friday"), tr("Saturday")];
  const canExport = (res: string) => ctx.has("export", res as never);
  return (
    <>
      <PageHeader title={tr("Reports & exports")} description={tr("Everything here respects your permissions and branch scope. Exports download as CSV.")} actions={<ButtonLink href="/reports/compare" variant="primary">{tr("Compare")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      <h2 className="mb-1 text-sm font-semibold text-muted">{tr("Branch comparison")} <span className="font-normal">{tr("(open items now; inspection score is the 90-day average)")}</span></h2>
      {rows.length === 0 ? <StateMessage title={tr("No branches to compare")}>{tr("Add branches to see them side by side.")}</StateMessage> : (
        <TableWrap label={tr("Branch comparison")}><thead><tr><Th>{tr("Branch")}</Th><Th num>{tr("Open tasks")}</Th><Th num>{tr("Overdue tasks")}</Th><Th num>{tr("Inspection score")}</Th><Th num>{tr("Open findings")}</Th><Th num>{tr("Open tickets")}</Th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><Td><Link className="font-medium text-brand" href={`/branches/${r.id}`}>{r.name}</Link></Td><Td num>{r.open_tasks}</Td><Td num>{r.overdue_tasks}</Td><Td num>{r.score === null ? "—" : `${r.score}%`}</Td><Td num>{r.open_findings}</Td><Td num>{r.open_tickets}</Td></tr>)}</tbody></TableWrap>)}
      <div className="mt-4 max-w-prose"><Panel title={tr("Export data (CSV)")}>
        <ul className="grid gap-1 sm:grid-cols-2">{EXPORTS.filter(([, , res]) => canExport(res)).map(([k, l]) => <li key={k}><a className="flex min-h-touch items-center rounded-md border border-line px-2 text-sm font-medium text-brand hover:bg-sunken" href={`/api/export/${k}`}>{tr(l)}</a></li>)}</ul>
        <p className="mt-1 text-xs text-muted">{tr("Spreadsheet formulas in cells are neutralised, so a file is safe to open.")}</p></Panel></div>
      <div className="mt-4 max-w-prose"><Panel title={tr("Custom reports")}>
        {mine.length === 0 ? <p className="text-sm text-muted">{tr("No saved reports yet. Build one with your own columns and filters.")}</p> : (
          <ul className="divide-y divide-line">{mine.map((m) => <li key={m.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span><span className="font-medium">{m.name}</span><span className="block text-xs text-muted">{about(m.dataset).label} · {m.grouped ? tr("totals") : tr("{0} column{1}", m.columns.length, m.columns.length === 1 ? "" : "s")}</span></span>
            <span className="flex items-center gap-1">{ctx.has("export", about(m.dataset).resource) && <a className="inline-flex min-h-touch items-center text-sm font-medium text-brand" href={`/api/export/custom/${m.id}`} download>{tr("Download")}</a>}
              {ctx.has("edit", "reports") && <form action={deleteCustomReport}><input type="hidden" name="id" value={m.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}</SubmitButton></form>}</span></li>)}</ul>)}
        {ctx.has("create", "reports") && <p className="mt-1"><Link href="/reports/builder" className="text-sm font-medium text-brand">{tr("Build a custom report")}</Link></p>}</Panel></div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Scheduled reports")}>{hist.schedules.length === 0 ? <p className="text-sm text-muted">{tr("Nothing scheduled.")}</p> : (
          <ul className="divide-y divide-line">{hist.schedules.map((x) => <li key={x.id} className="flex items-start justify-between gap-2 py-1.5 text-sm"><span><span className="font-medium">{kindLabel(x.kind)}</span> · {tr(titleCase(x.frequency))}{x.frequency === "weekly" && x.weekday !== null ? tr(" on {0}", days[x.weekday]) : ""}<span className="block text-xs text-muted">{tr("to {0} · {1}{2}", x.recipients.join(", "), x.last_run_at ? tr("last sent {0}", fmtDateTime(x.last_run_at, ctx.company.timezone)) : tr("not sent yet"), !x.active ? tr(" · switched off") : "")}</span></span>
            {canSchedule && <form action={removeSchedule}><input type="hidden" name="id" value={x.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}</SubmitButton></form>}</li>)}</ul>)}</Panel>
        {canSchedule && myKinds.length > 0 && <FormCard title={tr("Email a report on a schedule")}><form action={addSchedule} className="space-y-2"><Select label={tr("Report")} name="kind" options={myKinds} /><div className="grid grid-cols-2 gap-2"><Select label={tr("How often")} name="frequency" options={[{ value: "daily", label: tr("Every day") }, { value: "weekly", label: tr("Every week") }, { value: "monthly", label: tr("1st of the month") }]} /><Select label={tr("Weekly on")} name="weekday" defaultValue="1" options={days.map((d, i) => ({ value: String(i), label: d }))} /></div>
          <Field label={tr("Send to (emails, comma separated)")} name="recipients" required /><SubmitButton pending={tr("Saving…")}>{tr("Schedule")}</SubmitButton></form></FormCard>}
      </div>
      <h2 className="mb-1 mt-4 text-sm font-semibold text-muted">{tr("Export history")}</h2>
      {hist.runs.length === 0 ? <p className="text-sm text-muted">{tr("No exports yet.")}</p> : (
        <TableWrap label={tr("Export history")}><thead><tr><Th>{tr("When")}</Th><Th>{tr("Report")}</Th><Th>{tr("How")}</Th><Th>{tr("By")}</Th><Th num>{tr("Rows")}</Th><Th>{tr("Result")}</Th></tr></thead>
          <tbody>{hist.runs.map((r) => <tr key={r.id}><Td>{fmtDateTime(r.at, ctx.company.timezone)}</Td><Td>{kindLabel(r.kind)}</Td><Td>{r.trigger === "manual" ? tr("Downloaded") : tr("Scheduled")}</Td><Td>{r.who ?? "—"}</Td><Td num>{r.row_count}</Td><Td><Status tone={r.status === "ok" ? "ok" : "danger"}>{r.status === "ok" ? tr("OK") : tr("Failed")}</Status>{r.detail && <span className="block text-xs text-muted">{r.detail}</span>}</Td></tr>)}</tbody></TableWrap>)}
    </>
  );
}
