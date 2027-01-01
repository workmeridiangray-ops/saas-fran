import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions } from "@/lib/data/pickers";
import { Bars } from "@/components/charts/Bars";
import { Flash } from "@/components/ui/flash";
import { FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Metric, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { link } from "@/lib/mail";
import { summarise } from "@/lib/rules/survey";
import { closeSurvey, openFor, resolveFeedback } from "../actions";
import { BranchBoxes, SurveyForm, type SurveyRow } from "../SurveyForm";

export const generateMetadata = pageTitle("Customer feedback");
interface Answer { id: string; score: number; answers: Record<string, string>; comment: string; contact: string; needs_reply: boolean; resolved_at: string | null; resolution: string | null; who: string | null; created_at: string; branch: string; branch_id: string }

export default async function Survey({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; days?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { module: "marketing", what: tr("customer feedback") }); if (denied) return denied;
  const { id } = await params, sp = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound(); const days = ["30", "90", "365"].includes(sp.days ?? "") ? Number(sp.days) : 90, canManage = ctx.has("create", "marketing"), canAnswer = ctx.has("edit", "marketing");
  const d = await asUser(ctx.user.id, async (db) => {
    const s = await db.one<SurveyRow>("select * from surveys where id = $1 and company_id = $2", [id, ctx.companyId]); if (!s) return null;
    const ROW = "select r.id, r.score, r.answers, r.comment, r.contact, r.needs_reply, r.resolved_at, r.resolution, r.created_at, r.branch_id, b.name branch, (select coalesce(nullif(p.display_name, ''), p.email) from profiles p where p.id = r.resolved_by) who from survey_responses r join branches b on b.id = r.branch_id where r.survey_id = $1";
    return { s, branches: (await branchOptions(db, ctx.companyId)).map((b) => ({ value: b.id, label: b.name })), links: await db.q<{ id: string; branch_id: string; branch: string; token: string }>("select l.id, l.branch_id, b.name branch, l.token from survey_links l join branches b on b.id = l.branch_id where l.survey_id = $1 order by b.name", [id]),
      rows: await db.q<Answer>(`${ROW} and r.created_at > now() - make_interval(days => $2) order by r.created_at desc limit 5000`, [id, days]), low: await db.q<Answer>(`${ROW} and r.needs_reply order by r.resolved_at is not null, r.created_at desc limit 200`, [id]) };
  });
  if (!d) notFound(); const { s, rows, low, links } = d, tz = ctx.company.timezone, waiting = low.filter((r) => !r.resolved_at), avg = (a: Answer[]) => (a.length ? a.reduce((t, r) => t + r.score, 0) / a.length : 0);
  const head = <><nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/surveys" className="text-brand underline">{tr("Customer feedback")}</Link> / {s.name}</nav><PageHeader title={s.name} description={s.question} actions={<Status tone={s.status === "open" ? "ok" : "neutral"}>{s.status === "open" ? tr("Open") : s.status === "draft" ? tr("Draft") : tr("Closed")}</Status>} /><Flash ok={sp.ok} err={sp.err} /></>;
  if (s.status === "draft") return <>{head}{canManage ? <SurveyForm survey={s} branches={d.branches} /> : <StateMessage title={tr("Not open yet")}>{tr("Customers can't answer until someone opens it.")}</StateMessage>}</>;
  const tab = ["links", "follow"].includes(sp.tab ?? "") ? sp.tab! : "results", tabLink = (k: string, l: string) => <Link key={k} href={`/surveys/${id}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const byBranch = [...Map.groupBy(rows, (r) => r.branch_id).values()].map((a) => ({ name: a[0]!.branch, n: a.length, avg: avg(a), low: a.filter((r) => r.needs_reply).length, high: a.filter((r) => r.score >= 4).length })).sort((a, b) => a.avg - b.avg), words = (r: Answer) => s.questions.filter((q) => r.answers[q.id] !== undefined).map((q) => <p key={q.id} className="text-muted">{q.text} <span className="text-ink">{q.kind === "yes_no" ? (r.answers[q.id] === "yes" ? tr("Yes") : tr("No")) : r.answers[q.id]}</span></p>);
  const others = d.branches.filter((b) => !links.some((l) => l.branch_id === b.value));
  return (
    <>{head}
      <nav aria-label={tr("Survey pages")} className="mb-2 flex flex-wrap gap-1">{tabLink("results", tr("Results"))}{tabLink("follow", waiting.length ? tr("To follow up ({0})", waiting.length) : tr("To follow up"))}{tabLink("links", tr("Links and posters"))}</nav>
      {tab === "results" ? <>
        <nav aria-label={tr("Period")} className="mb-2 flex flex-wrap gap-2 text-sm">{([[30, tr("Last 30 days")], [90, tr("Last 90 days")], [365, tr("Last 12 months")]] as const).map(([n, l]) => <Link key={n} href={`/surveys/${id}?days=${n}`} aria-current={days === n ? "page" : undefined} className={`inline-flex min-h-touch items-center ${days === n ? "font-semibold" : "text-brand underline"}`}>{l}</Link>)}</nav>
        {rows.length === 0 ? <StateMessage title={tr("No answers yet")}>{tr("Put up the poster or send customers the link for their branch.")}</StateMessage> : <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3"><Metric label={tr("Average score")} value={avg(rows).toFixed(1)} href={`/surveys/${id}?days=${days}`} note={tr("out of 5")} /><Metric label={tr("Answers")} value={String(rows.length)} href={`/surveys/${id}?days=${days}`} note={tr("from {0} of {1} branches", byBranch.length, links.length)} /><Metric label={tr("To follow up")} value={String(waiting.length)} href={`/surveys/${id}?tab=follow`} note={tr("low scores nobody has dealt with")} tone={waiting.length ? "warn" : "neutral"} /></div>
          <div className="grid items-start gap-3 2xl:grid-cols-2"><Panel><Bars title={tr("Average score by branch, lowest first")} time={false} rows={byBranch.slice(0, 20).map((b) => ({ label: b.name, value: b.avg }))} format={(n) => n.toFixed(1)} /></Panel>
            <TableWrap label={tr("Results by branch")}><thead><tr><Th>{tr("Branch")}</Th><Th num>{tr("Answers")}</Th><Th num>{tr("Average score")}</Th><Th num>{tr("4 or 5")}</Th><Th num>{tr("Low scores")}</Th></tr></thead><tbody>{byBranch.map((b) => <tr key={b.name}><Td>{b.name}</Td><Td num>{b.n}</Td><Td num>{b.avg.toFixed(1)}</Td><Td num>{Math.round((b.high / b.n) * 100)}%</Td><Td num>{b.low}</Td></tr>)}</tbody></TableWrap></div>
          {s.questions.length > 0 && <Panel title={tr("The other questions")}><dl className="divide-y divide-line text-sm">{summarise(s.questions, rows.map((r) => r.answers)).map((q) => <div key={q.question.id} className="flex flex-wrap justify-between gap-2 py-1"><dt>{q.question.text}</dt><dd className="num">{q.answered === 0 ? "—" : q.average !== undefined ? tr("{0} of 5", q.average.toFixed(1)) : q.yes !== undefined ? tr("{0}% yes", q.yes) : tr("{0} wrote something", q.answered)}</dd></div>)}</dl></Panel>}
          <Panel title={tr("What people wrote")}>{rows.every((r) => !r.comment) ? <p className="text-sm text-muted">{tr("No comments in this period.")}</p> : <ul className="divide-y divide-line">{rows.filter((r) => r.comment).slice(0, 50).map((r) => <li key={r.id} className="py-1.5 text-sm"><p className="whitespace-pre-wrap break-words">{r.comment}</p><p className="text-xs text-muted">{tr("{0} of 5", r.score)} · {r.branch} · {fmtDateTime(r.created_at, tz)}</p></li>)}</ul>}</Panel></div>}</>
      : tab === "follow" ? (low.length === 0 ? <StateMessage title={tr("Nothing to follow up")}>{tr("Scores of {0} or less appear here and the branch manager is told.", s.low_at)}</StateMessage> :
        <ul className="grid items-start gap-2 lg:grid-cols-2">{low.map((r) => <li key={r.id} className="space-y-1 rounded-lg border border-line bg-surface p-2 text-sm shadow-raised">
          <div className="flex flex-wrap items-center justify-between gap-1"><p className="font-semibold">{tr("{0} of 5", r.score)} · {r.branch}</p><Status tone={r.resolved_at ? "ok" : "warn"}>{r.resolved_at ? tr("Dealt with") : tr("To follow up")}</Status></div>
          <p className="text-xs text-muted">{fmtDateTime(r.created_at, tz)}</p>{r.comment && <p className="whitespace-pre-wrap break-words">{r.comment}</p>}{words(r)}{r.contact && <p>{tr("Contact: {0}", r.contact)}</p>}
          {r.resolved_at ? <p className="border-t border-line pt-1">{r.resolution}<span className="block text-xs text-muted">{r.who} · {fmtDateTime(r.resolved_at, tz)}</span></p> : canAnswer && <form action={resolveFeedback} className="space-y-1 border-t border-line pt-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="survey_id" value={id} /><TextArea label={tr("What was done")} name="note" rows={2} required maxLength={1000} />{r.contact && <label className="flex min-h-touch items-center gap-1"><input type="checkbox" name="forget" defaultChecked className="h-2 w-2 accent-brand" />{tr("Delete their contact details")}</label>}<SubmitButton variant="secondary">{tr("Dealt with")}</SubmitButton></form>}</li>)}</ul>)
      : <div className="grid items-start gap-3 xl:grid-cols-2"><div className="space-y-3">
          <TableWrap label={tr("Links")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Link")}</Th><Th>{tr("Poster")}</Th></tr></thead><tbody>{links.map((l) => <tr key={l.id}><Td>{l.branch}</Td><Td><a href={`/feedback/${l.token}`} target="_blank" rel="noopener noreferrer" className="break-all text-brand underline">{link(`/feedback/${l.token}`)}</a></Td><Td><Link href={`/print/feedback/${l.id}`} aria-label={tr("Print the poster for {0}", l.branch)} className="inline-flex min-h-touch items-center font-medium text-brand">{tr("Print")}</Link></Td></tr>)}</tbody></TableWrap>
          {canManage && s.status === "open" && <form action={closeSurvey}><input type="hidden" name="id" value={id} /><SubmitButton variant="danger">{tr("Close the survey")}</SubmitButton></form>}</div>
          {canManage && (s.status === "closed" || others.length > 0) && <FormCard title={s.status === "closed" ? tr("Open again") : tr("Add branches")}><form action={openFor} className="space-y-2"><input type="hidden" name="id" value={id} /><BranchBoxes branches={s.status === "closed" ? d.branches : others} all={s.status === "closed"} /><SubmitButton>{s.status === "closed" ? tr("Open again") : tr("Add branches")}</SubmitButton></form></FormCard>}</div>}
    </>);
}
