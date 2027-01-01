import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addPlan, cancelJob, finishJob, moveAsset, openJob, startJob, stopPlan } from "../actions";
import { branchOptions, memberOptions } from "@/lib/data/pickers";
import { Attachments } from "@/components/records/Attachments";
import { Field, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, fmtDateTime, titleCase, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Equipment");
interface Job { id: string; kind: string; title: string; details: string; status: string; contractor: string | null; who: string | null; due_on: string | null; cost_minor: string | null; outcome: string | null; opened_at: string; finished_at: string | null }

export default async function AssetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "assets", { module: "assets", what: tr("assets") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const a = await db.one<{ name: string; serial: string | null; status: string; warranty_until: string | null; cost_minor: string | null; notes: string; branch_id: string; branch: string; timezone: string }>("select a.name, a.serial, a.status, a.warranty_until::text, a.cost_minor, a.notes, a.branch_id, b.name branch, b.timezone from assets a join branches b on b.id = a.branch_id where a.id = $1", [id]);
    return a ? { a, branches: await branchOptions(db, ctx.companyId), moves: await db.q<{ id: string; from: string; to: string; note: string; moved_at: string; who: string | null }>(`select m.id, coalesce(f.name, '—') "from", coalesce(t.name, '—') "to", m.note, m.moved_at, coalesce(nullif(p.display_name,''), p.email) who from asset_moves m left join branches f on f.id = m.from_branch left join branches t on t.id = m.to_branch left join profiles p on p.id = m.moved_by where m.asset_id = $1 order by m.moved_at desc limit 50`, [id]), people: await memberOptions(db, ctx.companyId),
      plans: await db.q<{ id: string; title: string; every_days: number; next_due: string; last_done: string | null }>("select id, title, every_days, next_due::text, last_done::text from asset_plans where asset_id = $1 and active order by next_due", [id]),
      jobs: await db.q<Job>("select j.id, j.kind, j.title, j.details, j.status, j.contractor, coalesce(nullif(p.display_name,''), p.email) who, j.due_on::text, j.cost_minor, j.outcome, j.opened_at, j.finished_at from asset_jobs j left join profiles p on p.id = j.assignee_id where j.asset_id = $1 order by j.finished_at desc nulls first, j.opened_at desc limit 200", [id]),
      sum: (await db.one<{ hours: string; times: number; spent: string }>("select coalesce((select sum(extract(epoch from coalesce(to_at, now()) - greatest(from_at, now() - interval '365 days')) / 3600) from asset_downtime where asset_id = $1 and coalesce(to_at, now()) > now() - interval '365 days'), 0) hours, (select count(*)::int from asset_downtime where asset_id = $1 and coalesce(to_at, now()) > now() - interval '365 days') times, coalesce((select sum(cost_minor) from asset_jobs where asset_id = $1 and status = 'done'), 0) spent", [id]))! } : null; });
  if (!d) notFound(); const { a } = d, today = todayIn(a.timezone), m = (n: string | number) => formatMinor(Number(n), ctx.company.currency), edit = ctx.has("edit", "assets") && a.status !== "disposed", add = ctx.has("create", "assets") && a.status !== "disposed";
  const open = d.jobs.filter((j) => !j.finished_at), past = d.jobs.filter((j) => j.finished_at), hours = Number(d.sum.hours), down = hours < 48 ? tr("{0} hours", Math.round(hours)) : tr("{0} days", Math.round(hours / 24));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/assets" className="text-brand underline">{tr("Assets & licences")}</Link> / {a.name}</nav>
      <PageHeader title={a.name} description={[a.branch, a.serial && tr("Serial {0}", a.serial), a.warranty_until && tr("Warranty until {0}", fmtDate(a.warranty_until))].filter(Boolean).join(" · ")} actions={<Status tone={a.status === "active" ? "ok" : a.status === "under_repair" ? "warn" : "neutral"}>{tr(titleCase(a.status))}</Status>} />
      <Flash ok={ok} err={err} />
      <dl className="mb-3 grid gap-2 sm:grid-cols-3">{([[tr("Out of use in the last year"), down, d.sum.times === 1 ? tr("1 time") : tr("{0} times", d.sum.times)], [tr("Spent on repairs and services"), m(d.sum.spent), a.cost_minor ? tr("Bought for {0}", m(a.cost_minor)) : ""], [tr("Next service"), d.plans[0] ? fmtDate(d.plans[0].next_due) : "—", d.plans[0]?.title ?? tr("No schedule")]] as const).map(([k, v, s]) => <div key={k} className="rounded-lg border border-line bg-surface p-2"><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-semibold tabular-nums">{v}</dd><dd className="text-sm text-muted">{s}</dd></div>)}</dl>
      {a.notes && <p className="mb-3 max-w-prose whitespace-pre-wrap text-sm">{a.notes}</p>}
      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          <Panel title={tr("Open jobs")}>{open.length === 0 ? <p className="text-sm text-muted">{tr("Nothing is waiting to be repaired or serviced.")}</p> : <ul className="divide-y divide-line">{open.map((j) => (
            <li key={j.id} className="py-2"><div className="flex flex-wrap items-start justify-between gap-1"><p className="font-medium">{j.title}</p><span className="flex gap-0.5"><Status tone="neutral">{j.kind === "service" ? tr("Service") : tr("Repair")}</Status><Status tone={j.status === "in_progress" ? "info" : "warn"}>{j.status === "in_progress" ? tr("In progress") : tr("Waiting")}</Status>{j.due_on && j.due_on < today && <Status tone="danger">{tr("Overdue")}</Status>}</span></div>
              <p className="text-sm text-muted">{[j.due_on && tr("Due {0}", fmtDate(j.due_on)), j.contractor, j.who, tr("opened {0}", fmtDateTime(j.opened_at, a.timezone))].filter(Boolean).join(" · ")}</p>{j.details && <p className="mt-0.5 whitespace-pre-wrap text-sm">{j.details}</p>}
              {edit && <form className="mt-1.5 grid gap-1.5 sm:grid-cols-2"><input type="hidden" name="id" value={j.id} /><input type="hidden" name="asset_id" value={id} /><Field label={tr("What was done")} name="outcome" /><Field label={tr("Cost ({0})", ctx.company.currency)} name="cost" inputMode="decimal" />
                {a.status === "under_repair" && <label className="flex min-h-touch items-center gap-1 text-sm sm:col-span-2"><input type="checkbox" name="back" defaultChecked />{tr("Back in use when the job is finished")}</label>}
                <div className="flex flex-wrap gap-1 sm:col-span-2"><SubmitButton formAction={finishJob} pending={tr("Saving…")}>{tr("Finish job")}</SubmitButton>{j.status === "open" && <SubmitButton variant="secondary" formAction={startJob} pending={tr("Saving…")}>{tr("Start job")}</SubmitButton>}<SubmitButton variant="secondary" formAction={cancelJob} pending={tr("Saving…")}>{tr("Cancel job")}</SubmitButton></div></form>}</li>))}</ul>}</Panel>
          <Panel title={tr("History")}>{past.length === 0 ? <p className="text-sm text-muted">{tr("No finished jobs yet.")}</p> : <ul className="divide-y divide-line">{past.map((j) => <li key={j.id} className="flex flex-wrap justify-between gap-1 py-1 text-sm"><span><span className="font-medium">{j.title}</span>{j.status === "cancelled" && <> <Status tone="neutral">{tr("Cancelled")}</Status></>}{j.outcome && <span className="block text-muted">{j.outcome}</span>}</span><span className="text-right text-muted">{fmtDate(j.finished_at, a.timezone)}{j.cost_minor && <span className="block tabular-nums">{m(j.cost_minor)}</span>}</span></li>)}</ul>}</Panel>
          {d.moves.length > 0 && <Panel title={tr("Where it has been")}><ul className="divide-y divide-line">{d.moves.map((x) => <li key={x.id} className="py-1 text-sm"><span className="font-medium">{tr("{0} to {1}", x.from, x.to)}</span><span className="block text-muted">{[fmtDateTime(x.moved_at, a.timezone), x.who, x.note].filter(Boolean).join(" · ")}</span></li>)}</ul></Panel>}
          <Attachments ctx={ctx} table="assets" id={id} back={`/assets/${id}`} title={tr("Manuals, receipts and photos")} canUpload={edit} />
        </div>
        <div className="space-y-3">
          <Panel title={tr("Service schedule")}>{d.plans.length === 0 ? <p className="text-sm text-muted">{tr("Nothing repeats yet.")}</p> : <ul className="divide-y divide-line">{d.plans.map((p) => <li key={p.id} className="flex items-center justify-between gap-1 py-1 text-sm"><span><span className="font-medium">{p.title}</span><span className={`block ${p.next_due < today ? "text-danger" : "text-muted"}`}>{tr("Every {0} days · next {1}", p.every_days, fmtDate(p.next_due))}</span>{p.last_done && <span className="block text-muted">{tr("Last done {0}", fmtDate(p.last_done))}</span>}</span>{edit && <form action={stopPlan}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="asset_id" value={id} /><SubmitButton variant="secondary" pending="…" aria-label={tr("Stop {0}", p.title)}>{tr("Stop")}</SubmitButton></form>}</li>)}</ul>}
            {add && <form action={addPlan} className="mt-2 space-y-1.5 border-t border-line pt-2"><input type="hidden" name="asset_id" value={id} /><Field label={tr("What has to be done")} name="title" required /><div className="grid grid-cols-2 gap-1.5"><Field label={tr("Every (days)")} name="every" type="number" min={1} max={3650} defaultValue="180" required /><Field label={tr("Next due")} name="next_due" type="date" required /></div><p className="text-xs text-muted">{tr("A job opens by itself a week before it's due, and whoever looks after the branch's equipment is told.")}</p><SubmitButton variant="secondary" pending={tr("Adding…")}>{tr("Add schedule")}</SubmitButton></form>}</Panel>
          {add && <Panel title={tr("Report a problem")}><form action={openJob} className="space-y-1.5"><input type="hidden" name="asset_id" value={id} /><Field label={tr("What's wrong")} name="title" required /><TextArea label={tr("Details")} name="details" rows={2} /><Field label={tr("Contractor")} name="contractor" /><Select label={tr("Who looks after it")} name="assignee_id" placeholder={tr("Nobody yet")} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} /><Field label={tr("Fix by")} name="due_on" type="date" />
            {edit && a.status === "active" && <label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="out" />{tr("It can't be used until it's repaired")}</label>}<SubmitButton pending={tr("Saving…")}>{tr("Open job")}</SubmitButton></form></Panel>}
          {edit && d.branches.length > 1 && <Panel title={tr("Move to another branch")}><form action={moveAsset} className="space-y-1.5"><input type="hidden" name="id" value={id} /><Select label={tr("Branch")} name="branch_id" placeholder={tr("Choose a branch")} options={d.branches.filter((b) => b.id !== a.branch_id).map((b) => ({ value: b.id, label: b.name }))} /><Field label={tr("Note")} name="note" maxLength={300} /><SubmitButton variant="secondary" pending={tr("Saving…")}>{tr("Move it")}</SubmitButton></form></Panel>}
        </div>
      </div>
    </>
  );
}
