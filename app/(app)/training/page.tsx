import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Training");

export default async function Training({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { module: "training", what: tr("training") }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    mine: await db.q<{ id: string; enrolment: string; title: string; status: string; score: number | null; expires_at: string | null; attempts: number; max_attempts: number; due_on: string | null; late: boolean }>("select c.id, e.id enrolment, c.title, e.status, e.score, e.expires_at, e.attempts, c.max_attempts, e.due_on::text, coalesce(e.status <> 'passed' and e.due_on < app.today(e.company_id), false) late from enrolments e join courses c on c.id = e.course_id where e.user_id = $1 and e.company_id = $2 order by e.status = 'passed', e.due_on nulls last, c.title", [ctx.user.id, ctx.companyId]),
    paths: await db.q<{ id: string; title: string; done: number; total: number; finished: boolean }>("select p.id, p.title, pp.finished_at is not null finished, count(*)::int total, (count(*) filter (where e.status = 'passed'))::int done from path_people pp join learning_paths p on p.id = pp.path_id join path_courses pc on pc.path_id = p.id left join enrolments e on e.course_id = pc.course_id and e.user_id = pp.user_id where pp.user_id = $1 and pp.company_id = $2 group by p.id, p.title, pp.finished_at order by pp.finished_at nulls first, p.title", [ctx.user.id, ctx.companyId]),
    sessions: await db.q<{ id: string; title: string; starts_at: string; place: string; timezone: string | null }>("select s.id, s.title, s.starts_at, s.place, b.timezone from session_people sp join training_sessions s on s.id = sp.session_id left join branches b on b.id = s.branch_id where sp.user_id = $1 and sp.company_id = $2 and s.status = 'planned' and s.starts_at > now() - interval '1 day' order by s.starts_at limit 20", [ctx.user.id, ctx.companyId]),
    courses: await db.q<{ id: string; title: string; pass_mark: number; assigned: string; passed: string }>("select c.id, c.title, c.pass_mark, (select count(*) from enrolments e where e.course_id = c.id) assigned, (select count(*) from enrolments e where e.course_id = c.id and e.status = 'passed' and (e.expires_at is null or e.expires_at > now())) passed from courses c where c.company_id = $1 and c.status = 'active' order by c.title", [ctx.companyId]),
    expiring: await db.q<{ title: string; who: string; expires_at: string }>("select c.title, coalesce(nullif(p.display_name,''), p.email) who, e.expires_at from enrolments e join courses c on c.id = e.course_id join profiles p on p.id = e.user_id where e.company_id = $1 and e.status = 'passed' and e.expires_at < now() + interval '30 days' order by e.expires_at limit 20", [ctx.companyId]),
  }));
  const manage = ctx.has("assign", "training");
  const tone = (s: string, exp: string | null): Tone => (s === "passed" ? (exp && new Date(exp) < new Date() ? "danger" : "ok") : s === "failed" ? "danger" : "info");
  return (
    <>
      <PageHeader title={tr("Training")} description={tr("Courses, quizzes, pass marks and certificate expiry.")} actions={<>{manage && <ButtonLink href="/training/paths">{tr("Learning paths")}</ButtonLink>}{manage && <ButtonLink href="/training/rules">{tr("Training by role")}</ButtonLink>}{manage && <ButtonLink href="/training/sessions">{tr("Sessions")}</ButtonLink>}{ctx.has("create", "training") ? <ButtonLink href="/training/new" variant="primary">{tr("New course")}</ButtonLink> : null}</>} />
      <Flash ok={ok} err={err} />
      <h2 className="mb-1 text-sm font-semibold text-muted">{tr("My training")}</h2>
      {d.mine.length === 0 ? <p className="mb-3 text-sm text-muted">{tr("Nothing is assigned to you.")}</p> : (
        <div className="mb-3"><TableWrap label={tr("My training")}><thead><tr><Th>{tr("Course")}</Th><Th>{tr("Status")}</Th><Th>{tr("Finish by")}</Th><Th num>{tr("Score")}</Th><Th>{tr("Valid until")}</Th><Th num>{tr("Attempts")}</Th><Th>{tr("Certificate")}</Th></tr></thead>
          <tbody>{d.mine.map((m) => <tr key={m.id}><Td><Link className="font-medium text-brand" href={`/training/${m.id}`}>{m.title}</Link></Td><Td><Status tone={tone(m.status, m.expires_at)}>{m.status === "passed" && m.expires_at && new Date(m.expires_at) < new Date() ? tr("Expired") : m.status === "assigned" ? tr("To do") : tr(titleCase(m.status))}</Status></Td><Td>{m.status === "passed" || !m.due_on ? "—" : <span className={m.late ? "font-medium text-danger" : ""}>{fmtDate(m.due_on)}{m.late && ` · ${tr("Late")}`}</span>}</Td><Td num>{m.score ?? "—"}</Td><Td>{m.expires_at ? fmtDate(m.expires_at, ctx.company.timezone) : "—"}</Td><Td num>{tr("{0} of {1}", m.attempts, m.max_attempts)}</Td><Td>{m.status === "passed" ? <Link className="font-medium text-brand" href={`/print/certificate/${m.enrolment}`} aria-label={tr("Certificate for {0}", m.title)}>{tr("Print")}</Link> : "—"}</Td></tr>)}</tbody></TableWrap></div>)}
      {(d.paths.length > 0 || d.sessions.length > 0) && <div className="mb-3 grid gap-3 lg:grid-cols-2">
        {d.paths.length > 0 && <Panel title={tr("My learning paths")}><ul className="divide-y divide-line">{d.paths.map((p) => <li key={p.id} className="py-1 text-sm"><span className="flex justify-between gap-2"><span className="font-medium">{p.title}</span><span className="text-muted">{p.finished ? tr("Finished") : tr("{0} of {1} courses", p.done, p.total)}</span></span><span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-sunken" aria-hidden><span className="block h-full bg-brand" style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} /></span></li>)}</ul></Panel>}
        {d.sessions.length > 0 && <Panel title={tr("Sessions to attend")}><ul className="divide-y divide-line">{d.sessions.map((x) => <li key={x.id} className="py-1 text-sm"><Link className="font-medium text-brand" href={`/training/sessions/${x.id}`}>{x.title}</Link><span className="block text-muted">{fmtDateTime(x.starts_at, x.timezone ?? ctx.company.timezone)}{x.place && ` · ${x.place}`}</span></li>)}</ul></Panel>}</div>}
      {manage && <>
        <h2 className="mb-1 text-sm font-semibold text-muted">{tr("Courses")}</h2>
        {d.courses.length === 0 ? <StateMessage title={tr("No courses yet")} actions={<ButtonLink href="/training/new" variant="primary">{tr("Create a course")}</ButtonLink>}>{tr("Write a lesson and a short quiz, then assign it to staff.")}</StateMessage> : (
          <TableWrap label={tr("Courses")}><thead><tr><Th>{tr("Course")}</Th><Th num>{tr("Pass mark")}</Th><Th num>{tr("Assigned")}</Th><Th num>{tr("Currently certified")}</Th></tr></thead>
            <tbody>{d.courses.map((c) => <tr key={c.id}><Td><Link className="font-medium text-brand" href={`/training/${c.id}`}>{c.title}</Link></Td><Td num>{c.pass_mark}%</Td><Td num>{c.assigned}</Td><Td num>{c.passed}</Td></tr>)}</tbody></TableWrap>)}
        {d.expiring.length > 0 && <div className="mt-3"><h2 className="mb-1 text-sm font-semibold text-muted">{tr("Certificates expiring within 30 days")}</h2><ul className="max-w-prose divide-y divide-line rounded-lg border border-line bg-surface px-2">{d.expiring.map((x, i) => <li key={i} className="flex justify-between py-1 text-sm"><span>{x.who} · {x.title}</span><span className={new Date(x.expires_at) < new Date() ? "text-danger" : "text-warn"}>{fmtDate(x.expires_at, ctx.company.timezone)}</span></li>)}</ul></div>}</>}
    </>
  );
}
