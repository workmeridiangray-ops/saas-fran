import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { assignCourse, notYet, signPractical, takeQuiz } from "../actions";
import { memberOptions } from "@/lib/data/pickers";
import { Field } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, PageHeader, Panel, Status } from "@/components/ui";
import { attemptsLeft } from "@/lib/rules/training";
import { fmtDate, titleCase } from "@/lib/format";

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { module: "training", what: tr("training") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    // The answer key is never selected for learners: only question text and options leave the database layer.
    const c = await db.one<{ id: string; title: string; description: string; lesson: string; practical: string; pass_mark: number; max_attempts: number; validity_days: number | null; questions: { q: string; options: string[] }[] }>(
      "select id, title, description, lesson, practical, pass_mark, max_attempts, validity_days, (select jsonb_agg(jsonb_build_object('q', x->>'q', 'options', x->'options')) from jsonb_array_elements(questions) x) questions from courses where id = $1", [id]);
    if (!c) return null;
    return { c, e: await db.one<{ id: string; status: string; score: number | null; attempts: number; practical_note: string; expires_at: string | null }>("select id, status, score, attempts, practical_note, expires_at from enrolments where course_id = $1 and user_id = $2", [id, ctx.user.id]),
      people: await memberOptions(db, ctx.companyId),
      roster: await db.q<{ id: string; user_id: string; practical_note: string; who: string; status: string; score: number | null; expires_at: string | null; due_on: string | null; late: boolean }>("select e.due_on::text, coalesce(e.status <> 'passed' and e.due_on < app.today(e.company_id), false) late, coalesce(nullif(p.display_name,''), p.email) who, e.id, e.user_id, e.practical_note, e.status, e.score, e.expires_at from enrolments e join profiles p on p.id = e.user_id where e.course_id = $1 order by 1", [id]) };
  });
  if (!d) notFound(); const { c, e } = d; const manage = ctx.has("assign", "training");
  const expired = e?.status === "passed" && e.expires_at && new Date(e.expires_at) < new Date();
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training" className="text-brand underline">{tr("Training")}</Link> / {c.title}</nav>
      <PageHeader title={c.title} description={tr("{0} Pass mark {1}% · {2} attempts{3}", c.description, c.pass_mark, c.max_attempts, c.validity_days ? tr(" · valid {0} days", c.validity_days) : "")} />
      <Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-2">
          {c.lesson && <Panel title={tr("Lesson")}><article className="max-w-prose whitespace-pre-wrap text-base leading-relaxed">{c.lesson}</article></Panel>}
          {c.practical && <Panel title={tr("Practical check")}><p className="max-w-prose whitespace-pre-wrap text-sm">{c.practical}</p><p className="mt-1 text-xs text-muted">{tr("After the quiz, a trainer watches you do this and signs it off.")}</p></Panel>}
          {e ? (
            e.status === "practical" ? <Alert tone="info" title={tr("Quiz passed. Show a trainer what you can do")}>{e.practical_note ? tr("To practise: {0}", e.practical_note) : tr("Ask your manager to watch you and sign it off.")}</Alert> :
            e.status === "passed" && !expired ? <Alert tone="ok" title={e.score === null ? tr("You completed this course") : tr("You passed with {0}%", e.score)}>{e.expires_at ? tr("Valid until {0}.", fmtDate(e.expires_at, ctx.company.timezone)) : tr("This certification doesn't expire.")} <Link className="font-medium text-brand" href={`/print/certificate/${e.id}`}>{tr("Print certificate")}</Link></Alert> : (
              <Panel title={expired ? tr("Your certification expired: retake the quiz") : tr("Quiz")}>
                {e.status === "failed" && <p className="mb-1 text-sm text-danger">{tr("Your last score was {0}%. You need {1}%. {2} attempt{3} left.", e.score, c.pass_mark, attemptsLeft(c.max_attempts, e.attempts), attemptsLeft(c.max_attempts, e.attempts) === 1 ? "" : "s")}</p>}
                {attemptsLeft(c.max_attempts, e.attempts) === 0 ? <p className="text-sm">{tr("You've used all your attempts. Ask your manager to reassign the course.")}</p> : (
                  <form action={takeQuiz} className="space-y-2"><input type="hidden" name="course_id" value={id} />
                    {c.questions.map((q, i) => <fieldset key={i} className="rounded-md border border-line p-1.5"><legend className="px-0.5 text-sm font-medium">{i + 1}. {q.q}</legend>
                      {q.options.map((o, j) => <label key={j} className="flex min-h-touch items-center gap-1 text-sm"><input type="radio" name={`q${i}`} value={j} required />{o}</label>)}</fieldset>)}
                    <SubmitButton pending={tr("Marking…")}>{tr("Submit quiz")}</SubmitButton></form>)}</Panel>)
          ) : !manage && <p className="text-sm text-muted">{tr("This course isn't assigned to you.")}</p>}
        </div>
        {manage && <div className="space-y-2">
          <Panel title={tr("Assign")}><form action={assignCourse} className="space-y-1.5"><input type="hidden" name="course_id" value={id} />
            <Field label={tr("Finish by (optional)")} name="due_on" type="date" /><fieldset><legend className="sr-only">{tr("People")}</legend><div className="max-h-[14rem] overflow-y-auto">{d.people.map((p) => <label key={p.user_id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="user_ids" value={p.user_id} />{p.name}</label>)}</div></fieldset>
            <SubmitButton pending={tr("Assigning…")}>{tr("Assign course")}</SubmitButton><p className="text-xs text-muted">{tr("Reassigning someone who failed or whose certificate expired restarts their attempts.")}</p></form></Panel>
          {d.roster.some((r) => r.status === "practical") && <Panel title={tr("Waiting for a practical check")}><ul className="divide-y divide-line">{d.roster.filter((r) => r.status === "practical").map((r) => <li key={r.id} className="py-1.5 text-sm"><p className="font-medium">{r.who}</p>{r.practical_note && <p className="text-muted">{r.practical_note}</p>}{r.user_id === ctx.user.id ? <p className="text-muted">{tr("Someone else must sign you off.")}</p> : <form className="mt-1 space-y-1"><input type="hidden" name="course_id" value={id} /><input type="hidden" name="enrolment" value={r.id} /><Field label={tr("Note for {0}", r.who)} name="note" /><div className="flex flex-wrap gap-1"><SubmitButton formAction={signPractical} pending={tr("Saving…")}>{tr("Sign off")}</SubmitButton><SubmitButton variant="secondary" formAction={notYet} pending={tr("Saving…")}>{tr("Not yet")}</SubmitButton></div></form>}</li>)}</ul></Panel>}
          <Panel title={tr("Completion")}>{d.roster.length === 0 ? <p className="text-sm text-muted">{tr("Not assigned yet.")}</p> : <ul className="divide-y divide-line">{d.roster.map((r, i) => <li key={i} className="flex items-center justify-between py-1 text-sm"><span>{r.who}{r.status !== "passed" && r.due_on && <span className={`block text-xs ${r.late ? "text-danger" : "text-muted"}`}>{r.late ? tr("Late: due {0}", fmtDate(r.due_on)) : tr("Finish by {0}", fmtDate(r.due_on))}</span>}</span><Status tone={r.status === "passed" ? "ok" : r.status === "failed" ? "danger" : "info"}>{r.status === "assigned" ? tr("To do") : r.status === "practical" ? tr("Practical check") : `${tr(titleCase(r.status))}${r.score !== null ? ` ${r.score}%` : ""}`}</Status></li>)}</ul>}</Panel></div>}
      </div>
    </>
  );
}
