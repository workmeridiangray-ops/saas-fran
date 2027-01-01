import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { memberOptions } from "@/lib/data/pickers";
import { addAutomation, removeAutomation, saveApprovals } from "../../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel } from "@/components/ui";
import { ACTION_LABEL } from "@/lib/rules/studio";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Approvals and automatic actions");
export default async function TypePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { action: "configure", what: tr("the configuration studio") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const t = await db.one<{ id: string; plural: string; statuses: string[]; approve_statuses: string[] }>("select id, plural, statuses, approve_statuses from record_types where id = $1 and company_id = $2", [id, ctx.companyId]); if (!t) return null;
    return { t, roles: await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 order by name", [ctx.companyId]), people: await memberOptions(db, ctx.companyId),
      fields: await db.q<{ key: string; label: string }>("select key, label from custom_fields where record_type_id = $1 and not archived and kind <> 'link' order by position", [id]),
      rules: await db.q<{ id: string; on_status: string; action: string; message: string; due_days: number | null; role: string | null; person: string | null; field: string | null; field_value: unknown }>("select a.id, a.on_status, a.action, a.message, a.due_days, r.name role, coalesce(nullif(p.display_name,''), p.email) person, f.label field, a.field_value from automations a left join roles r on r.id = a.role_id left join profiles p on p.id = a.assignee_id left join custom_fields f on f.record_type_id = a.record_type_id and f.key = a.field_key where a.record_type_id = $1 order by a.created_at", [id]),
      failed: await db.q<{ id: string; action: string; detail: string; at: string }>("select x.id, x.action, x.detail, x.at from automation_runs x join records r on r.id = x.record_id where r.record_type_id = $1 and not x.ok order by x.id desc limit 10", [id]) };
  });
  if (!d) notFound(); const { t } = d; const st = t.statuses.map((s) => ({ value: s, label: s }));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">{tr("Configuration studio")}</Link> / {t.plural}</nav>
      <PageHeader title={tr("{0}: approvals and automatic actions", t.plural)} description={t.statuses.join(" → ")} /><Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">
        <FormCard title={tr("Approval")}><form action={saveApprovals} className="space-y-2"><input type="hidden" name="id" value={t.id} />
          <fieldset><legend className="text-sm">{tr("Only people whose role can approve records may move one to:")}</legend>{t.statuses.slice(1).map((s) => <label key={s} className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="approve" value={s} defaultChecked={t.approve_statuses.includes(s)} className="h-2 w-2" />{s}</label>)}</fieldset><SubmitButton>{tr("Save approval rule")}</SubmitButton></form></FormCard>
        <Panel title={tr("Automatic actions")}>
          {d.rules.length === 0 ? <p className="text-sm text-muted">{tr("None yet. Add one to tell people, create a task or fill in a field when a record reaches a status.")}</p> : (
            <ul className="divide-y divide-line">{d.rules.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span>{tr("When it becomes")} <span className="font-medium">{r.on_status}</span>: {r.action === "notify_role" ? tr("tell everyone with the role {0}", tr(r.role)) : r.action === "notify_creator" ? tr("tell the person who created it") : r.action === "create_task" ? tr("create the task “{0}”{1}{2}", r.message, r.person ? tr(" for {0}", r.person) : "", r.due_days !== null ? tr(", due in {0} days", r.due_days) : "") : tr("set {0} to {1}", r.field ?? tr("an archived field"), String(r.field_value))}</span>
              <form action={removeAutomation}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="type" value={t.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}</SubmitButton></form></li>)}</ul>)}
          {d.failed.length > 0 && <div className="mt-2 border-t border-line pt-2"><p className="text-sm font-medium text-danger">{tr("Recent problems")}</p><ul className="text-sm">{d.failed.map((x) => <li key={x.id}>{tr(ACTION_LABEL[x.action])}: {x.detail} <span className="text-muted">{fmtDateTime(x.at, ctx.company.timezone)}</span></li>)}</ul></div>}
        </Panel>
        <FormCard title={tr("Add an automatic action")}><form action={addAutomation} className="space-y-2"><input type="hidden" name="id" value={t.id} />
          <Select label={tr("When it becomes")} name="on_status" options={st} /><Select label={tr("Do this")} name="action" options={Object.entries(ACTION_LABEL).map(([value, label]) => ({ value, label }))} />
          <Select label={tr("Role to tell")} name="role_id" placeholder={tr("Only for telling a role")} options={d.roles.map((r) => ({ value: r.id, label: tr(r.name) }))} />
          <Field label={tr("Message or task title")} name="message" maxLength={200} hint={tr("{title} and {number} are replaced with the record's own.")} />
          <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Task for")} name="assignee_id" placeholder={tr("Nobody yet")} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} /><Field label={tr("Task due in (days)")} name="due_days" type="number" min={0} max={365} /></div>
          <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Field to fill in")} name="field_key" placeholder={tr("Only for filling in")} options={d.fields.map((x) => ({ value: x.key, label: x.label }))} /><Field label={tr("Value")} name="field_value" hint={tr("For a date: today. For yes/no: yes.")} /></div>
          <SubmitButton pending={tr("Adding…")}>{tr("Add action")}</SubmitButton></form></FormCard>
      </div>
    </>
  );
}
