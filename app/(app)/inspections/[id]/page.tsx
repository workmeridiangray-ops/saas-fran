import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { completeInspection, disputeInspection, followUp, keepResult, setResultAside } from "../actions";
import { memberOptions } from "@/lib/data/pickers";
import { Field, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, PageHeader, Panel, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, fmtDateTime, titleCase, todayIn } from "@/lib/format";
import type { TemplateItem } from "@/lib/rules/inspection";

const SEV: Record<string, Tone> = { minor: "neutral", major: "warn", critical: "danger" };

export default async function InspectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "inspections", { module: "inspections", what: tr("inspections") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const i = await db.one<{ id: string; status: string; scheduled_for: string; completed_at: string | null; offline: boolean; performed_at: string | null; score: string | null; critical_failed: boolean; set_aside: boolean; answers: { answers?: Record<string, string>; comments?: Record<string, string> }; inspector_id: string; follows: string | null; branch: string; template: string; items: TemplateItem[] }>(
      "select i.*, b.name branch, t.name template, t.items from inspections i join branches b on b.id = i.branch_id join inspection_templates t on t.id = i.template_id where i.id = $1", [id]);
    return i ? { i, people: i.status === "completed" && ctx.has("create", "inspections") ? await memberOptions(db, ctx.companyId) : [], before: i.follows ? await db.one<{ id: string; score: string | null; completed_at: string | null }>("select id, score, completed_at from inspections where id = $1", [i.follows]) : null, after: await db.q<{ id: string; status: string; score: string | null; scheduled_for: string }>("select id, status, score, scheduled_for::text from inspections where follows = $1 order by scheduled_for", [id]),
      disputes: await db.q<{ id: string; status: string; reason: string; raised_at: string; raised_by: string; who: string | null; decision: string | null; decider: string | null }>("select d.id, d.status, d.reason, d.raised_at, d.raised_by, coalesce(nullif(p.display_name,''), p.email) who, d.decision, coalesce(nullif(q.display_name,''), q.email) decider from inspection_disputes d left join profiles p on p.id = d.raised_by left join profiles q on q.id = d.decided_by where d.inspection_id = $1 order by d.raised_at desc", [id]), findings: await db.q<{ id: string; text: string; severity: string; status: string }>("select id, text, severity, status from findings where inspection_id = $1 order by created_at", [id]) } : null;
  });
  if (!d) notFound(); const { i } = d; const mayConduct = i.status === "scheduled" && (i.inspector_id === ctx.user.id || ctx.has("approve", "inspections"));
  const ans = i.answers?.answers ?? {}; const com = i.answers?.comments ?? {};
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/inspections" className="text-brand underline">{tr("Inspections")}</Link> / {i.branch}</nav>
      <PageHeader title={`${i.template} · ${i.branch}`} description={tr("Scheduled {0}{1}", fmtDate(i.scheduled_for), i.offline && i.performed_at ? tr(" · done offline {0}, synced {1}", fmtDateTime(i.performed_at, ctx.company.timezone), fmtDateTime(i.completed_at, ctx.company.timezone)) : "")} actions={<Status tone={i.status === "completed" ? "ok" : "info"}>{tr(titleCase(i.status))}</Status>} />
      <Flash ok={ok} err={err} />
      {d.before && <p className="mb-2 text-sm"><Link className="font-medium text-brand" href={`/inspections/${d.before.id}`}>{tr("Follows up the inspection of {0}", fmtDate(d.before.completed_at, ctx.company.timezone))}</Link> · {tr("It scored {0}%", Number(d.before.score))}{i.status === "completed" && <> · <span className={Number(i.score) >= Number(d.before.score) ? "text-ok" : "text-danger"}>{Number(i.score) === Number(d.before.score) ? tr("No change") : tr("{0} points since then", `${Number(i.score) > Number(d.before.score) ? "+" : "−"}${Math.abs(Number(i.score) - Number(d.before.score))}`)}</span></>}</p>}
      {i.status === "completed" && (
        <div className="mb-3 space-y-2"><Panel><p className="text-sm text-muted">{tr("Score")}</p><p className="text-2xl font-semibold tabular-nums">{Number(i.score)}%</p>{i.set_aside && <p className="mt-1 text-sm"><Status tone="neutral">{tr("Set aside")}</Status> {tr("It no longer counts in averages.")}</p>}{i.critical_failed && <Alert tone="danger" title={tr("Critical failure")}>{tr("The score is capped at 70% because a critical item failed.")}</Alert>}</Panel>
          {d.disputes.map((x) => <Panel key={x.id} title={x.status === "open" ? tr("Disputed") : x.status === "kept" ? tr("Dispute: result kept") : tr("Dispute: result set aside")}><p className="text-sm"><span className="font-medium">{x.who}</span>: {x.reason}</p>{x.decision && <p className="mt-1 text-sm"><span className="font-medium">{x.decider}</span>: {x.decision}</p>}
            {x.status === "open" && (ctx.has("approve", "inspections") && ![x.raised_by, i.inspector_id].includes(ctx.user.id) ? <form className="mt-2 space-y-1.5"><input type="hidden" name="id" value={id} /><input type="hidden" name="dispute" value={x.id} /><Field label={tr("Your decision and why")} name="note" required /><div className="flex flex-wrap gap-1"><SubmitButton formAction={keepResult} pending={tr("Saving…")}>{tr("Keep the result")}</SubmitButton><SubmitButton variant="secondary" formAction={setResultAside} pending={tr("Saving…")}>{tr("Set it aside and inspect again")}</SubmitButton></div></form> : <p className="mt-1 text-sm text-muted">{tr("Waiting for someone else who approves inspections.")}</p>)}</Panel>)}
          {!i.set_aside && !d.disputes.some((x) => x.status === "open") && i.completed_at && Date.now() - new Date(i.completed_at).getTime() < 60 * 86_400_000 && <details className="max-w-prose"><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Dispute this result")}</summary><form action={disputeInspection} className="mt-1 space-y-1.5"><input type="hidden" name="id" value={id} /><TextArea label={tr("What is wrong with it?")} name="reason" rows={3} required /><SubmitButton variant="secondary" pending={tr("Sending…")}>{tr("Send for review")}</SubmitButton></form></details>}
          {d.after.length > 0 && <Panel title={tr("Checked again")}><ul className="divide-y divide-line">{d.after.map((x) => <li key={x.id} className="flex items-center justify-between gap-2 py-1 text-sm"><Link className="font-medium text-brand" href={`/inspections/${x.id}`}>{fmtDate(x.scheduled_for)}</Link>{x.status === "completed" ? <span className="tabular-nums">{Number(x.score)}%</span> : <Status tone="info">{tr(titleCase(x.status))}</Status>}</li>)}</ul></Panel>}
          {ctx.has("create", "inspections") && !d.after.some((x) => x.status === "scheduled") && <details className="max-w-prose"><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Plan a follow-up inspection")}</summary><form action={followUp} className="mt-1 space-y-1.5"><input type="hidden" name="id" value={id} /><div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Date")} name="date" type="date" min={todayIn(ctx.company.timezone)} required /><Select label={tr("Inspector")} name="inspector_id" defaultValue={i.inspector_id} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} /></div><p className="text-xs text-muted">{tr("The same questions at the same branch, so the two results can be compared.")}</p><SubmitButton variant="secondary" pending={tr("Scheduling…")}>{tr("Plan follow-up")}</SubmitButton></form></details>}
          {d.findings.length > 0 && <Panel title={tr("Findings")}><ul className="divide-y divide-line">{d.findings.map((f) => <li key={f.id} className="flex items-center justify-between gap-2 py-1 text-sm"><Link className="font-medium text-brand" href={`/inspections/findings/${f.id}`}>{f.text}</Link><span className="flex gap-1"><Status tone={SEV[f.severity]!}>{tr(titleCase(f.severity))}</Status><Status tone={f.status === "verified" ? "ok" : "warn"}>{tr(titleCase(f.status))}</Status></span></li>)}</ul></Panel>}</div>)}
      {mayConduct ? (
        <form action={completeInspection} className="max-w-prose space-y-1.5"><input type="hidden" name="id" value={id} />
          <ul className="space-y-1.5">{i.items.map((it) => (
            <li key={it.id} className="rounded-lg border border-line bg-surface p-2"><fieldset><legend className="text-sm font-medium">{it.text} <span className="text-xs font-normal text-muted">{tr("weight {0}{1}", it.weight, it.critical ? tr(" · critical") : "")}</span></legend>
              <div className="mt-1 flex flex-wrap gap-1">{[["pass", tr("Pass")], ["fail", tr("Fail")], ["na", "N/A"]].map(([v, l]) => <label key={v} className="inline-flex min-h-touch cursor-pointer items-center rounded-md border border-line-strong px-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft"><input type="radio" name={`a:${it.id}`} value={v} className="sr-only" />{l}</label>)}</div>
              <input name={`c:${it.id}`} placeholder={tr("What you found (required if failed)")} aria-label={tr("Comment for {0}", it.text)} className="mt-1 min-h-touch w-full rounded-md border border-line-strong bg-surface px-1.5 text-sm" /></fieldset></li>))}</ul>
          <p className="text-xs text-muted">{tr("Failed items become findings. You can attach photos to each finding afterwards.")}</p>
          <SubmitButton pending={tr("Scoring…")}>{tr("Complete inspection")}</SubmitButton></form>
      ) : i.status === "completed" ? (
        <TableWrap label={tr("Results")}><thead><tr><Th>{tr("Item")}</Th><Th>{tr("Result")}</Th><Th>{tr("Comment")}</Th></tr></thead><tbody>{i.items.map((it) => <tr key={it.id}><Td>{it.text}</Td><Td><Status tone={ans[it.id] === "pass" ? "ok" : ans[it.id] === "fail" ? "danger" : "neutral"}>{ans[it.id] === "na" ? "N/A" : tr(titleCase(ans[it.id] ?? ""))}</Status></Td><Td>{com[it.id] || "—"}</Td></tr>)}</tbody></TableWrap>
      ) : <p className="text-sm text-muted">{tr("Only the assigned inspector can conduct this inspection.")}</p>}
    </>
  );
}
