import { Stamp } from "@/lib/stale";
import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { commentTicket, declareIncident, updateTicket } from "../actions";
import { Attachments } from "@/components/records/Attachments";
import { branchOptions, memberOptions, departmentOptions } from "@/lib/data/pickers";
import { Field, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { CustomValuesList } from "@/components/studio/CustomValuesList";
import { Alert, PageHeader, Panel, Status, type Tone } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";

const TONE: Record<string, Tone> = { open: "info", in_progress: "info", resolved: "ok", closed: "neutral" };

export default async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { module: "tickets", what: tr("tickets") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const t = await db.one<{ stamp: string; id: string; number: string; title: string; body: string; kind: string; category: string; status: string; priority: string; resolution: string | null; created_at: string; branch: string | null; department: string | null; department_id: string | null; assignee: string | null; creator: string | null }>(
      "select t.xmin::text stamp, t.*, b.name branch, (select name from departments where id = t.department_id) department, coalesce(nullif(pa.display_name,''), pa.email) assignee, coalesce(nullif(pc.display_name,''), pc.email) creator from tickets t left join branches b on b.id = t.branch_id left join profiles pa on pa.id = t.assignee_id left join profiles pc on pc.id = t.created_by where t.id = $1", [id]);
    return t ? { t, major: !!(await db.one("select 1 from major_incidents where ticket_id = $1", [id])), branches: await branchOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId), departments: await departmentOptions(db, ctx.companyId), comments: await db.q<{ body: string; created_at: string; author: string }>("select c.body, c.created_at, coalesce(nullif(p.display_name,''), p.email) author from ticket_comments c join profiles p on p.id = c.author_id where c.ticket_id = $1 order by c.created_at", [id]) } : null;
  });
  if (!d) notFound(); const { t } = d; const closed = t.status === "closed";
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/tickets" className="text-brand underline">{tr("Tickets")}</Link> / {t.number}</nav>
      <PageHeader title={t.title} description={tr("{0} · {1} · {2} · by {3} on {4}", tr(titleCase(t.kind)), t.category, [t.branch ?? tr("Company-wide"), t.department].filter(Boolean).join(", "), t.creator ?? "—", fmtDateTime(t.created_at, ctx.company.timezone))} actions={<Status tone={TONE[t.status] ?? "neutral"}>{tr(titleCase(t.status))}</Status>} />
      <Flash ok={ok} err={err} />
      {d.major && <div className="mb-3 max-w-prose"><Alert tone="danger" title={tr("This is a major incident")}><Link className="font-medium text-brand underline" href={`/tickets/incidents/${id}`}>{tr("Open the incident page")}</Link></Alert></div>}
      <CustomValuesList entity="tickets" id={t.id} userId={ctx.user.id} companyId={ctx.companyId} />
      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-2">
          <Panel title={tr("Description")}><p className="whitespace-pre-wrap text-sm">{t.body || tr("No description.")}</p>{t.resolution && <p className="mt-2 text-sm"><span className="text-xs text-muted">{tr("Resolution")}</span><br />{t.resolution}</p>}</Panel>
          <Attachments ctx={ctx} table="tickets" id={id} back={`/tickets/${id}`} canUpload={!closed} />
          <Panel title={tr("Conversation")}>{d.comments.length === 0 ? <p className="text-sm text-muted">{tr("No comments yet.")}</p> : <ul className="space-y-1.5">{d.comments.map((c, i) => <li key={i} className="text-sm"><strong className="font-medium">{c.author}</strong> <span className="text-xs text-muted">{fmtDateTime(c.created_at, ctx.company.timezone)}</span><br />{c.body}</li>)}</ul>}
            {!closed && <form action={commentTicket} className="mt-2 space-y-1"><input type="hidden" name="id" value={id} /><TextArea label={tr("Add a comment")} name="body" rows={2} /><SubmitButton variant="secondary" pending={tr("Posting…")}>{tr("Post comment")}</SubmitButton></form>}</Panel>
        </div>
        {ctx.has("edit", "tickets") && !closed && <div className="space-y-2"><Panel title={tr("Update")}><form action={updateTicket} className="space-y-2"><input type="hidden" name="id" value={id} /><Stamp v={d.t.stamp} />
          <Select label={tr("Status")} name="to" defaultValue={t.status} options={["open", "in_progress", "resolved", "closed"].map((s) => ({ value: s, label: tr(titleCase(s)) }))} />
          <Select label={tr("Assign to")} name="assignee_id" placeholder={tr("Keep as is")} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} />
          {d.departments.length > 0 && <Select label={tr("Department")} name="department_id" defaultValue={t.department_id ?? "none"} options={[{ value: "none", label: tr("None") }, ...d.departments.map((x) => ({ value: x.id, label: x.name })), ...(t.department_id && !d.departments.some((x) => x.id === t.department_id) ? [{ value: t.department_id, label: t.department ?? "—" }] : [])]} />}
          <Field label={tr("Resolution (required to resolve or close)")} name="resolution" /><SubmitButton pending={tr("Saving…")}>{tr("Save")}</SubmitButton></form></Panel>
          {!d.major && t.status !== "resolved" && d.branches.length > 0 && <details className="rounded-lg border border-line bg-surface p-2"><summary className="flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Declare a major incident")}</summary><form action={declareIncident} className="mt-1 space-y-2"><input type="hidden" name="id" value={id} /><p className="text-sm text-muted">{tr("For something serious that affects several people or branches. They get one page to follow, and every update.")}</p><TextArea label={tr("What is affected")} name="impact" rows={2} required /><fieldset><legend className="text-sm font-medium">{tr("Branches affected")}</legend><div className="max-h-[12rem] overflow-y-auto">{d.branches.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="branch_ids" value={b.id} defaultChecked={b.name === t.branch} />{b.name}</label>)}</div></fieldset><Select label={tr("Who leads the response")} name="lead_id" defaultValue={ctx.user.id} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} /><SubmitButton variant="danger" pending={tr("Sending…")}>{tr("Declare and tell them")}</SubmitButton></form></details>}</div>}
      </div>
    </>
  );
}
