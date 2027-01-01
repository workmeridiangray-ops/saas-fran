import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addTaskComment, addTaskNeed, removeTaskNeed, setTaskStatus } from "../actions";
import { Field, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { CustomValuesList } from "@/components/studio/CustomValuesList";
import { PageHeader, Panel, Status, type Tone } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";

const TONE: Record<string, Tone> = { open: "info", in_progress: "info", blocked: "warn", done: "ok", cancelled: "neutral" };

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { module: "tasks", what: tr("tasks") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const t = await db.one<{ id: string; title: string; description: string; status: string; priority: string; due_at: string | null; requires_evidence: boolean; evidence_note: string | null; completed_at: string | null; branch: string | null; department: string | null; tz: string | null; assignee: string | null; creator: string | null }>(
      `select t.*, b.name branch, (select name from departments where id = t.department_id) department, b.timezone tz, coalesce(nullif(pa.display_name,''), pa.email) assignee, coalesce(nullif(pc.display_name,''), pc.email) creator
         from tasks t left join branches b on b.id = t.branch_id left join profiles pa on pa.id = t.assignee_id left join profiles pc on pc.id = t.created_by where t.id = $1`, [id]);
    return t ? { t, needs: await db.q<{ id: string; title: string | null; status: string | null }>("select l.needs_id id, n.title, n.status from task_needs l left join tasks n on n.id = l.needs_id where l.task_id = $1 order by n.title", [id]),
      open: await db.q<{ id: string; title: string; branch: string | null }>("select o.id, o.title, b.name branch from tasks o left join branches b on b.id = o.branch_id where o.company_id = $2 and o.id <> $1 and o.status in ('open','in_progress','blocked') and not exists (select 1 from task_needs l where l.task_id = $1 and l.needs_id = o.id) order by (o.branch_id is not distinct from (select branch_id from tasks where id = $1)) desc, o.due_at nulls last, o.title limit 200", [id, ctx.companyId]), comments: await db.q<{ body: string; created_at: string; author: string }>("select c.body, c.created_at, coalesce(nullif(p.display_name,''), p.email) author from task_comments c join profiles p on p.id = c.author_id where c.task_id = $1 order by c.created_at", [id]) } : null;
  });
  if (!d) notFound(); const { t } = d; const closed = t.status === "done" || t.status === "cancelled";
  const btn = (to: string, label: string, variant: "primary" | "secondary" | "danger" = "secondary") => <form key={to} action={setTaskStatus}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={to} /><SubmitButton variant={variant} pending="…">{label}</SubmitButton></form>;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/tasks" className="text-brand underline">{tr("Tasks")}</Link> / {t.title}</nav>
      <PageHeader title={t.title} description={tr("{0} · assigned to {1} · created by {2}", [t.branch ?? tr("Company-wide"), t.department].filter(Boolean).join(", "), t.assignee ?? tr("nobody"), t.creator ?? "—")} actions={<Status tone={TONE[t.status] ?? "neutral"}>{tr(titleCase(t.status))}</Status>} />
      <Flash ok={ok} err={err} />
      <CustomValuesList entity="tasks" id={t.id} userId={ctx.user.id} companyId={ctx.companyId} />
      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-2">
          <Panel title={tr("Details")}><p className="whitespace-pre-wrap text-sm">{t.description || tr("No details.")}</p>
            <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-3"><div><dt className="text-xs text-muted">{tr("Due")}</dt><dd>{fmtDateTime(t.due_at, t.tz ?? ctx.company.timezone)}</dd></div><div><dt className="text-xs text-muted">{tr("Priority")}</dt><dd>{tr(titleCase(t.priority))}</dd></div><div><dt className="text-xs text-muted">{tr("Completed")}</dt><dd>{fmtDateTime(t.completed_at, t.tz ?? ctx.company.timezone)}</dd></div></dl>
            {t.evidence_note && <p className="mt-2 text-sm"><span className="text-xs text-muted">{tr("Proof of completion")}</span><br />{t.evidence_note}</p>}</Panel>
          {(d.needs.length > 0 || (!closed && d.open.length > 0 && ctx.has("edit", "tasks"))) && <Panel title={tr("Waits for")}>
            {d.needs.length === 0 ? <p className="text-sm text-muted">{tr("Nothing. It can be finished at any time.")}</p> : <ul className="divide-y divide-line">{d.needs.map((n) => <li key={n.id} className="flex flex-wrap items-center justify-between gap-1 py-0.5 text-sm">{n.title ? <Link href={`/tasks/${n.id}`} className="font-medium text-brand">{n.title}</Link> : <span>{tr("A task you can't see")}</span>}
              <span className="flex items-center gap-1">{n.status && <Status tone={TONE[n.status] ?? "neutral"}>{tr(titleCase(n.status))}</Status>}{!closed && ctx.has("edit", "tasks") && <form action={removeTaskNeed}><input type="hidden" name="id" value={id} /><input type="hidden" name="needs_id" value={n.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}<span className="sr-only"> {n.title}</span></SubmitButton></form>}</span></li>)}</ul>}
            {!closed && ctx.has("edit", "tasks") && d.open.length > 0 && <form action={addTaskNeed} className="mt-1.5 flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={id} /><div className="min-w-0 flex-1"><Select label={tr("Must be finished first")} name="needs_id" required placeholder={tr("Choose a task")} options={d.open.map((o) => ({ value: o.id, label: o.branch ? `${o.title} (${o.branch})` : o.title }))} /></div><SubmitButton variant="secondary" pending="…">{tr("Add")}</SubmitButton></form>}
          </Panel>}
          <Panel title={tr("Comments")}>
            {d.comments.length === 0 ? <p className="text-sm text-muted">{tr("No comments yet.")}</p> : <ul className="space-y-1.5">{d.comments.map((c, i) => <li key={i} className="text-sm"><strong className="font-medium">{c.author}</strong> <span className="text-xs text-muted">{fmtDateTime(c.created_at, ctx.company.timezone)}</span><br />{c.body}</li>)}</ul>}
            <form action={addTaskComment} className="mt-2 space-y-1"><input type="hidden" name="id" value={id} /><TextArea label={tr("Add a comment")} name="body" rows={2} /><SubmitButton variant="secondary" pending={tr("Posting…")}>{tr("Post comment")}</SubmitButton></form>
          </Panel>
        </div>
        <Panel title={tr("Update")}>
          {closed ? <><p className="mb-1 text-sm text-muted">{tr("This task is {0}. Reopen it to continue.", tr(titleCase(t.status)).toLowerCase())}</p>{btn("open", tr("Reopen"))}</> : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">{t.status !== "in_progress" && btn("in_progress", tr("Start"))}{t.status !== "blocked" && btn("blocked", tr("Mark blocked"))}{btn("cancelled", tr("Cancel task"), "danger")}</div>
              {ctx.has("edit", "tasks") && <Link href={`/tasks/bulk?${new URLSearchParams({ id, back: `/tasks/${id}` })}`} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Change who, when or how urgent")}</Link>}
              <form action={setTaskStatus} className="space-y-1.5 border-t border-line pt-2"><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="done" />
                <Field label={t.requires_evidence ? tr("Proof of completion (required)") : tr("Completion note")} name="evidence_note" required={t.requires_evidence} hint={t.requires_evidence ? tr("Say what was done and where the evidence is.") : undefined} />
                <SubmitButton pending={tr("Completing…")}>{tr("Mark done")}</SubmitButton></form>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
