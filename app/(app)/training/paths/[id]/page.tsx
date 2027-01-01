import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { notFound } from "next/navigation";
import { assignPath } from "../../actions";
import { memberOptions } from "@/lib/data/pickers";
import { PageHeader, Panel, Status } from "@/components/ui";

export const generateMetadata = pageTitle("Learning path");

export default async function PathPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { action: "assign", module: "training", what: tr("learning paths") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const p = await db.one<{ title: string; description: string }>("select title, description from learning_paths where id = $1 and company_id = $2", [id, ctx.companyId]);
    return p ? { p, courses: await db.q<{ id: string; title: string }>("select c.id, c.title from path_courses pc join courses c on c.id = pc.course_id where pc.path_id = $1 order by pc.position", [id]), people: await memberOptions(db, ctx.companyId),
      on: await db.q<{ user_id: string; who: string; finished: boolean; now: string | null }>("select x.user_id, coalesce(nullif(p.display_name,''), p.email) who, x.finished_at is not null finished, (select c.title from path_courses pc join courses c on c.id = pc.course_id left join enrolments e on e.course_id = c.id and e.user_id = x.user_id where pc.path_id = x.path_id and e.status is distinct from 'passed' order by pc.position limit 1) \"now\" from path_people x join profiles p on p.id = x.user_id where x.path_id = $1 order by 2", [id]) } : null; });
  if (!d) notFound();
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training" className="text-brand underline">{tr("Training")}</Link> / <Link href="/training/paths" className="text-brand underline">{tr("Learning paths")}</Link> / {d.p.title}</nav>
      <PageHeader title={d.p.title} description={d.p.description} /><Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]"><div className="space-y-3">
        <Panel title={tr("Courses in order")}><ol className="list-decimal space-y-0.5 pl-3 text-sm">{d.courses.map((c) => <li key={c.id}><Link className="font-medium text-brand" href={`/training/${c.id}`}>{c.title}</Link></li>)}</ol></Panel>
        <Panel title={tr("Progress")}>{d.on.length === 0 ? <p className="text-sm text-muted">{tr("Not assigned yet.")}</p> : <ul className="divide-y divide-line">{d.on.map((x) => <li key={x.user_id} className="flex items-center justify-between gap-2 py-1 text-sm"><span>{x.who}</span>{x.finished ? <Status tone="ok">{tr("Finished")}</Status> : <span className="text-muted">{tr("Now on: {0}", x.now ?? "—")}</span>}</li>)}</ul>}</Panel></div>
        <Panel title={tr("Assign")}><form action={assignPath} className="space-y-1.5"><input type="hidden" name="path_id" value={id} /><fieldset><legend className="sr-only">{tr("People")}</legend><div className="max-h-[18rem] overflow-y-auto">{d.people.map((p) => <label key={p.user_id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="user_ids" value={p.user_id} />{p.name}</label>)}</div></fieldset><SubmitButton pending={tr("Assigning…")}>{tr("Assign path")}</SubmitButton><p className="text-xs text-muted">{tr("Courses they have already passed are skipped.")}</p></form></Panel></div>
    </>
  );
}
