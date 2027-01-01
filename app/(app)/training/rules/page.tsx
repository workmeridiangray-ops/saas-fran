import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addCourseRule, endCourseRule } from "../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, TableWrap, Td, Th } from "@/components/ui";

export const generateMetadata = pageTitle("Training by role");

export default async function TrainingRules({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { action: "assign", module: "training", what: tr("training by role") }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    roles: await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 order by name", [ctx.companyId]),
    what: await db.q<{ id: string; title: string; path: boolean }>("select id, title, false path from courses where company_id = $1 and status = 'active' union all select id, title, true from learning_paths where company_id = $1 and status = 'active' order by 3, 2", [ctx.companyId]),
    rules: await db.q<{ id: string; title: string; href: string; path: boolean; role_ids: string[]; due_days: number; late: number }>("select r.id, coalesce(c.title, p.title) title, case when r.course_id is null then '/training/paths/' || r.path_id else '/training/' || r.course_id end href, r.path_id is not null path, r.role_ids, r.due_days, (select count(*)::int from enrolments e where e.course_id = r.course_id and e.status <> 'passed' and e.due_on < app.today(r.company_id)) late from course_rules r left join courses c on c.id = r.course_id left join learning_paths p on p.id = r.path_id where r.company_id = $1 and r.active order by 2", [ctx.companyId]) }));
  const roleName = (id: string) => { const r = d.roles.find((x) => x.id === id); return r ? tr(r.name) : "—"; };
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training" className="text-brand underline">{tr("Training")}</Link> / {tr("Training by role")}</nav>
      <PageHeader title={tr("Training by role")} description={tr("Say which courses each role needs. Everyone who has the role, or is given it later, gets the course on their own list with a date to finish it by.")} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_22rem]">
        {d.rules.length === 0 ? <StateMessage title={tr("No rules yet")}>{tr("Until you add one, courses are given to people one by one from each course.")}</StateMessage> : (
          <TableWrap label={tr("Training by role")}><thead><tr><Th>{tr("Course")}</Th><Th>{tr("Who needs it")}</Th><Th num>{tr("Days to finish")}</Th><Th num>{tr("Late now")}</Th><Th><span className="sr-only">{tr("Remove")}</span></Th></tr></thead>
            <tbody>{d.rules.map((r) => <tr key={r.id}><Td><Link className="font-medium text-brand" href={r.href}>{r.title}</Link>{r.path && <span className="block text-xs text-muted">{tr("Learning path")}</span>}</Td><Td>{r.role_ids.length === 0 ? tr("Everyone") : r.role_ids.map(roleName).join(", ")}</Td><Td num>{r.path ? "—" : r.due_days}</Td><Td num>{r.path ? "—" : r.late}</Td>
              <Td><form action={endCourseRule}><input type="hidden" name="id" value={r.id} /><SubmitButton variant="secondary" pending="…" aria-label={tr("Remove {0}", r.title)}>{tr("Remove")}</SubmitButton></form></Td></tr>)}</tbody></TableWrap>)}
        {d.what.length === 0 ? <StateMessage title={tr("No courses yet")}>{tr("Write a lesson and a short quiz, then assign it to staff.")}</StateMessage> : <FormCard title={tr("Add a rule")}><form action={addCourseRule} className="space-y-2">
          <Select label={tr("Course or learning path")} name="what" options={d.what.map((x) => ({ value: `${x.path ? "path" : "course"}:${x.id}`, label: x.path ? tr("{0} (learning path)", x.title) : x.title }))} />
          <fieldset><legend className="text-sm font-medium">{tr("Roles that need it")}</legend><p className="text-xs text-muted">{tr("Tick none for everyone who works here.")}</p><div className="max-h-[14rem] overflow-y-auto">{d.roles.map((r) => <label key={r.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="role_ids" value={r.id} />{tr(r.name)}</label>)}</div></fieldset>
          <Field label={tr("Days to finish")} name="due_days" type="number" min={1} max={365} defaultValue="14" required hint={tr("For single courses. They're reminded three days before, and given it again when a certificate runs out.")} />
          <SubmitButton pending={tr("Saving…")}>{tr("Add rule")}</SubmitButton></form></FormCard>}
      </div>
    </>
  );
}
