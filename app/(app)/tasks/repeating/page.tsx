import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions, memberOptions, departmentOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDate, titleCase, todayIn } from "@/lib/format";
import { addSchedule, toggleSchedule } from "./actions";

export const generateMetadata = pageTitle("Repeating tasks");

export default async function Repeating({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { module: "tasks", what: tr("tasks") }); if (denied) return denied;
  const { ok, err } = await searchParams, canAdd = ctx.has("create", "tasks"), canEdit = ctx.has("edit", "tasks"), EVERY: Record<string, string> = { day: tr("Every day"), weekday: tr("Monday to Friday"), week: tr("Every week"), month: tr("Every month") };
  const d = await asUser(ctx.user.id, async (db) => ({
    rows: await db.q<{ id: string; title: string; every: string; due_time: string; next_on: string; active: boolean; branch: string | null; assignee: string | null }>(
      `select s.id, s.title, s.every, to_char(s.due_time, 'HH24:MI') due_time, s.next_on::text, s.active, b.name branch, p.name assignee from task_schedules s left join branches b on b.id = s.branch_id
         left join public.company_people($1) p on p.user_id = s.assignee_id where s.company_id = $1 order by s.active desc, s.next_on, s.title limit 300`, [ctx.companyId]),
    branches: canAdd ? await branchOptions(db, ctx.companyId) : [], people: canAdd ? await memberOptions(db, ctx.companyId) : [], departments: canAdd ? await departmentOptions(db, ctx.companyId) : [] }));
  return (
    <>
      <PageHeader title={tr("Repeating tasks")} description={tr("Set the work once. A task appears on each day it's due, where the branch is.")} actions={<ButtonLink href="/tasks">{tr("All tasks")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      {d.rows.length === 0 ? <div className="mb-3"><StateMessage title={tr("Nothing repeats yet")}>{tr("Use this for work such as a weekly deep clean or a monthly fire-door check.")}</StateMessage></div> : (
        <div className="mb-3"><TableWrap label={tr("Repeating tasks")}><thead><tr><Th>{tr("Task")}</Th><Th>{tr("Repeats")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Assignee")}</Th><Th>{tr("Next")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Actions")}</span></Th></tr></thead>
          <tbody>{d.rows.map((s) => <tr key={s.id}><Td><span className="font-medium">{s.title}</span></Td><Td>{EVERY[s.every]}, {s.due_time}</Td><Td>{s.branch ?? tr("Company")}</Td><Td>{s.assignee ?? <span className="text-muted">{tr("Unassigned")}</span>}</Td><Td>{s.active ? fmtDate(s.next_on) : "—"}</Td>
            <Td><Status tone={s.active ? "ok" : "neutral"}>{s.active ? tr("Active") : tr("Paused")}</Status></Td>
            <Td>{canEdit && <form action={toggleSchedule}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="to" value={s.active ? "off" : "on"} /><SubmitButton variant="secondary" pending="…">{s.active ? tr("Pause") : tr("Start again")}<span className="sr-only"> {s.title}</span></SubmitButton></form>}</Td></tr>)}</tbody></TableWrap></div>
      )}
      {canAdd && <FormCard title={tr("Add a repeating task")}>
        <form action={addSchedule} className="space-y-2">
          <Field label={tr("Title")} name="title" required maxLength={200} />
          <TextArea label={tr("Details")} name="description" />
          <div className="grid gap-2 sm:grid-cols-2">
            <Select label={tr("Repeats")} name="every" defaultValue="week" options={Object.entries(EVERY).map(([value, label]) => ({ value, label }))} />
            <Field label={tr("First day")} name="start_on" type="date" required defaultValue={todayIn(ctx.company.timezone)} hint={tr("Weekly and monthly tasks keep this day.")} />
            <Field label={tr("Due at")} name="due_time" type="time" required defaultValue="17:00" hint={tr("In the branch's time zone.")} />
            <Select label={tr("Priority")} name="priority" defaultValue="normal" options={["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: tr(titleCase(v)) }))} />
            <Select label={tr("Branch")} name="branch_id" placeholder={tr("Company-wide")} options={d.branches.map((b) => ({ value: b.id, label: b.name }))} />
            {d.departments.length > 0 && <Select label={tr("Department")} name="department_id" placeholder={tr("None")} options={d.departments.map((x) => ({ value: x.id, label: x.name }))} />}
            <Select label={tr("Assign to")} name="assignee_id" placeholder={tr("Unassigned")} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} />
          </div>
          <label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="requires_evidence" /> {tr("Require proof of completion")}</label>
          <SubmitButton pending={tr("Saving…")}>{tr("Save repeating task")}</SubmitButton>
        </form>
      </FormCard>}
    </>
  );
}
