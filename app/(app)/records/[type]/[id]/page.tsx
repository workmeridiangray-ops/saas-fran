import { Stamp } from "@/lib/stale";
import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { loadType } from "../../data";
import { askToMove, moveRecord, updateRecord } from "../../actions";
import { cancelRequest } from "@/app/(app)/approvals/actions";
import { loadFields } from "@/lib/studio";
import { nextStatuses } from "@/lib/rules/records";
import { ACTION_LABEL, isVisible, showValue, type CustomValues } from "@/lib/rules/studio";
import { ReadLayout } from "@/components/studio/ReadLayout";
import { CustomFields } from "@/components/studio/CustomFields";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, PageHeader, Panel, Status } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";

export default async function RecordPage({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "records", { what: tr("records") }); if (denied) return denied;
  const { type, id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const t = await loadType(db, ctx.companyId, type); if (!t) return null;
    const r = await db.one<{ stamp: string; id: string; number: string; title: string; status: string; custom: CustomValues; created_at: string; updated_at: string; branch: string | null; who: string | null }>(
      "select r.xmin::text stamp, r.id, r.number, r.title, r.status, r.custom, r.created_at, r.updated_at, b.name branch, coalesce(p.display_name, p.email) who from records r left join branches b on b.id = r.branch_id left join profiles p on p.id = r.created_by where r.id = $1 and r.record_type_id = $2", [id, t.id]);
    if (!r) return null;
    return { t, r, defs: await loadFields(db, ctx.companyId, "records", t.id),
      linked: await db.q<{ id: string; number: string; title: string; status: string; slug: string; plural: string }>("select x.id, x.number, x.title, x.status, y.slug, y.plural from records x join record_types y on y.id = x.record_type_id join custom_fields f on f.record_type_id = x.record_type_id and f.kind = 'link' and f.link_type_id = $2 where x.company_id = $3 and x.custom ->> f.key = $1 order by x.created_at desc limit 50", [id, t.id, ctx.companyId]),
      routes: await db.q<{ status: string; steps: { label: string }[] }>("select status, steps from record_approvals where record_type_id = $1", [t.id]),
      asks: await db.q<{ id: string; status: string; to_status: string; current_step: number; steps: { label: string }[]; requester_id: string; who: string | null; created_at: string; reason: string | null }>("select q.id, q.status, q.to_status, q.current_step, q.steps, q.requester_id, coalesce(nullif(p.display_name, ''), p.email) who, q.created_at, (select reason from approval_decisions where request_id = q.id and outcome = 'rejected') reason from approval_requests q left join profiles p on p.id = q.requester_id where q.kind = 'record' and q.subject_id = $1 order by q.created_at desc limit 10", [id]),
      locked: (await db.one<{ w: string | null }>("select app.record_waiting($1) w", [id]))!.w,
      runs: await db.q<{ id: string; action: string; ok: boolean; detail: string | null; task_id: string | null; at: string }>("select id, action, ok, detail, task_id, at from automation_runs where record_id = $1 order by id desc limit 20", [id]) };
  });
  if (!d) notFound();
  const { t, r } = d; const wait = d.asks.find((a) => a.status === "pending"), canEdit = ctx.has("edit", "records") && !d.locked; const routed = (x: string) => d.routes.find((a) => a.status === x); const moves = canEdit ? nextStatuses(t.flow, t.statuses, r.status) : []; const gated = (x: string) => !routed(x) && !!t.approve_statuses?.includes(x) && !ctx.has("approve", "records");
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href={`/records/${t.slug}`} className="text-brand underline">{t.plural}</Link> / {r.number}</nav>
      <PageHeader title={r.title} description={tr("{0} · {1} · added {2}{3}", r.number, r.branch ?? tr("No branch"), fmtDateTime(r.created_at, ctx.company.timezone), r.who ? tr(" by {0}", r.who) : "")} actions={<Status tone="info">{r.status}</Status>} />
      <Flash ok={ok} err={err} />
      {d.locked && <div className="mb-3"><Alert tone="info" title={tr("Waiting for approval to become {0}", d.locked)}>{wait ? <><p>{wait.steps.map((s, i) => <span key={i} className={i === wait.current_step ? "font-semibold" : ""}>{i > 0 && " → "}{i < wait.current_step && "✓ "}{tr(s.label)}</span>)}</p><p>{tr("Sent by {0}, {1}. Nothing on this record can change until it's decided.", wait.who ?? "—", fmtDateTime(wait.created_at, ctx.company.timezone))}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">{ctx.has("view", "approvals") && <Link href={`/approvals?open=${wait.id}`} className="inline-flex min-h-touch items-center font-medium text-brand underline">{tr("Open the request")}</Link>}{wait.requester_id === ctx.user.id && <form action={cancelRequest}><input type="hidden" name="id" value={wait.id} /><input type="hidden" name="back" value={`/records/${t.slug}/${r.id}`} /><SubmitButton variant="secondary" pending={tr("Withdrawing…")}>{tr("Withdraw request")}</SubmitButton></form>}</div></> : <p>{tr("Nothing on this record can change until it's decided.")}</p>}</Alert></div>}
      {!d.locked && d.asks[0]?.status === "rejected" && <div className="mb-3"><Alert tone="warn" title={tr("Not approved to become {0}", d.asks[0].to_status)}>{d.asks[0].reason}</Alert></div>}
      {moves.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1"><span className="text-sm text-muted">{tr("Move to:")}</span>
          {moves.filter((s) => !gated(s)).map((s) => <form key={s} action={routed(s) ? askToMove : moveRecord}><input type="hidden" name="type" value={t.slug} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={s} /><button className="min-h-touch rounded-md border border-line-strong bg-surface px-2 text-sm font-medium hover:bg-sunken">{routed(s) ? tr("{0} (ask for approval)", s) : s}</button></form>)}{moves.some(gated) && <span className="text-sm text-muted">{tr("{0} needs someone who can approve records.", moves.filter(gated).join(", "))}</span>}</div>)}
      {canEdit ? (
        <FormCard title={tr("Details")} className={t.layout ? "!max-w-none" : ""}>
          {/* keyed by the last change, so an automatic action never leaves an old value in the form to be saved back */}
          <form key={new Date(r.updated_at).getTime()} action={updateRecord} className="space-y-2"><Stamp v={r.stamp} /><input type="hidden" name="type" value={t.slug} /><input type="hidden" name="id" value={r.id} />
            <Field label={tr("Title")} name="title" defaultValue={r.title} required maxLength={200} /><CustomFields defs={d.defs} values={r.custom} layout={t.layout} /><SubmitButton>{tr("Save changes")}</SubmitButton></form>
        </FormCard>
      ) : t.layout ? <FormCard title={tr("Details")} className="!max-w-none"><ReadLayout layout={t.layout} defs={d.defs} values={r.custom} /></FormCard> : <FormCard title={tr("Details")}><dl className="grid gap-x-3 gap-y-1 sm:grid-cols-2">{d.defs.filter((f) => isVisible(f, (k) => String(r.custom[k] ?? ""))).map((f) => <div key={f.key}><dt className="text-xs text-muted">{f.label}</dt><dd className="text-sm">{showValue(f, r.custom[f.key])}</dd></div>)}</dl></FormCard>}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {d.defs.some((f) => f.kind === "link" && r.custom[f.key]) && <Panel title={tr("Linked to")}><ul className="space-y-0.5 text-sm">{d.defs.filter((f) => f.kind === "link" && r.custom[f.key]).map((f) => <li key={f.key}><span className="text-muted">{f.label}: </span><Link className="text-brand underline" href={`/records/${f.link_slug}/${r.custom[f.key]}`}>{showValue(f, r.custom[f.key])}</Link></li>)}</ul></Panel>}
        {d.linked.length > 0 && <Panel title={tr("Linked from")}><ul className="space-y-0.5 text-sm">{d.linked.map((x) => <li key={x.id}><Link className="text-brand underline" href={`/records/${x.slug}/${x.id}`}>{x.number} · {x.title}</Link> <span className="text-muted">{x.plural} · {x.status}</span></li>)}</ul></Panel>}
        {d.asks.length > 0 && <Panel title={tr("Approval history")}><ul className="space-y-0.5 text-sm">{d.asks.map((a) => <li key={a.id}>{a.to_status}: <span className="font-medium">{tr(titleCase(a.status))}</span> <span className="text-muted">{fmtDateTime(a.created_at, ctx.company.timezone)} · {a.who ?? "—"}</span>{a.reason && <span className="block text-muted">“{a.reason}”</span>}</li>)}</ul></Panel>}
        {d.runs.length > 0 && <Panel title={tr("Automatic actions")}><ul className="space-y-0.5 text-sm">{d.runs.map((x) => <li key={x.id}>{tr(ACTION_LABEL[x.action]) ?? x.action} <span className="text-muted">{fmtDateTime(x.at, ctx.company.timezone)}</span>{x.task_id && <> · <Link className="text-brand underline" href={`/tasks/${x.task_id}`}>{tr("Open task")}</Link></>}{!x.ok && <span className="block text-danger">{tr("Didn't work: {0}", x.detail)}</span>}</li>)}</ul></Panel>}
      </div>
    </>
  );
}
