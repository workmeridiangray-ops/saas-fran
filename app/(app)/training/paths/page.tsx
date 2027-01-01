import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { createPath } from "../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { PageHeader, StateMessage, TableWrap, Td, Th } from "@/components/ui";

export const generateMetadata = pageTitle("Learning paths");

export default async function Paths({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { action: "assign", module: "training", what: tr("learning paths") }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    paths: await db.q<{ id: string; title: string; courses: string; people: number; finished: number }>("select p.id, p.title, (select string_agg(c.title, ' → ' order by pc.position) from path_courses pc join courses c on c.id = pc.course_id where pc.path_id = p.id) courses, (select count(*)::int from path_people x where x.path_id = p.id) people, (select count(*)::int from path_people x where x.path_id = p.id and x.finished_at is not null) finished from learning_paths p where p.company_id = $1 and p.status = 'active' order by p.title", [ctx.companyId]),
    courses: await db.q<{ id: string; title: string }>("select id, title from courses where company_id = $1 and status = 'active' order by title", [ctx.companyId]) }));
  const options = d.courses.map((c) => ({ value: c.id, label: c.title }));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training" className="text-brand underline">{tr("Training")}</Link> / {tr("Learning paths")}</nav>
      <PageHeader title={tr("Learning paths")} description={tr("Courses taken in order. Passing one gives the person the next.")} /><Flash ok={ok} err={err} />
      {d.paths.length === 0 ? <StateMessage title={tr("No learning paths yet")}>{tr("Put courses in order, for example everything a new starter needs, then assign them in one go.")}</StateMessage> : (
        <TableWrap label={tr("Learning paths")}><thead><tr><Th>{tr("Path")}</Th><Th>{tr("Courses in order")}</Th><Th num>{tr("Assigned")}</Th><Th num>{tr("Finished")}</Th></tr></thead><tbody>{d.paths.map((p) => <tr key={p.id}><Td><Link className="font-medium text-brand" href={`/training/paths/${p.id}`}>{p.title}</Link></Td><Td>{p.courses}</Td><Td num>{p.people}</Td><Td num>{p.finished}</Td></tr>)}</tbody></TableWrap>)}
      {ctx.has("create", "training") && (d.courses.length < 2 ? <p className="mt-3 text-sm text-muted">{tr("Create at least two courses before making a path.")}</p> : (
        <FormCard title={tr("New learning path")} className="mt-3 max-w-prose"><form action={createPath} className="space-y-2"><Field label={tr("Title")} name="title" required /><Field label={tr("Short description")} name="description" />
          {Array.from({ length: Math.min(8, d.courses.length) }, (_, i) => <Select key={i} label={tr("Course {0}", i + 1)} name={`course:${i + 1}`} placeholder={tr("None")} options={options} />)}
          <SubmitButton pending={tr("Creating…")}>{tr("Create path")}</SubmitButton></form></FormCard>))}
    </>
  );
}
