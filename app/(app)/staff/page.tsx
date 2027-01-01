import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDate, titleCase, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Staff records");

export default async function Staff({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "people", { module: "people", what: tr("staff records") }); if (denied) return denied;
  const { q = "", ok, err } = await searchParams, today = todayIn(ctx.company.timezone);
  const all = await asUser(ctx.user.id, (db) => db.q<{ user_id: string; name: string; email: string; status: string; branches: string | null; roles: string | null; job_title: string; employment: string; started_on: string | null; ends_on: string | null; steps_left: number }>("select user_id, name, email, status, branches, roles, job_title, employment, started_on::text, ends_on::text, steps_left from public.staff_directory($1)", [ctx.companyId]));
  const rows = all.filter((r) => `${r.name} ${r.email} ${r.job_title} ${r.branches ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <PageHeader title={tr("Staff records")} description={tr("Job details, contacts, training and the joining and leaving checklists.")} actions={<><ButtonLink href="/staff/skills">{tr("Skills")}</ButtonLink>{ctx.has("edit", "people") && <ButtonLink href="/staff/lists">{tr("Edit checklists")}</ButtonLink>}<ButtonLink href={`/staff/${ctx.user.id}`}>{tr("My record")}</ButtonLink></>} /><Flash ok={ok} err={err} />
      {all.length > 8 && <form className="mb-2 flex items-end gap-1"><div><label htmlFor="staff-q" className="mb-0.5 block text-xs font-medium text-muted">{tr("Find a person")}</label><input id="staff-q" name="q" defaultValue={q} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm" /></div><button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-2 text-sm font-medium">{tr("Search")}</button></form>}
      <TableWrap label={tr("Staff")}><thead><tr><Th>{tr("Person")}</Th><Th>{tr("Job")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Started")}</Th><Th>{tr("Status")}</Th></tr></thead><tbody>{rows.map((r) => <tr key={r.user_id}>
        <Td><Link className="font-medium text-brand" href={`/staff/${r.user_id}`}>{r.name}</Link><span className="block text-xs text-muted">{r.email}</span></Td><Td>{r.job_title || (r.roles ? r.roles.split(", ").map((x) => tr(x)).join(", ") : "—")}<span className="block text-xs text-muted">{tr(titleCase(r.employment))}</span></Td><Td>{r.branches ?? tr("Whole company")}</Td><Td>{r.started_on ? fmtDate(r.started_on) : "—"}</Td>
        <Td><span className="flex flex-wrap gap-0.5">{r.status !== "active" ? <Status tone="neutral">{tr("Suspended")}</Status> : r.ends_on && r.ends_on < today ? <Status tone="danger">{tr("Left, still has access")}</Status> : r.ends_on ? <Status tone="warn">{tr("Leaves {0}", fmtDate(r.ends_on))}</Status> : <Status tone="ok">{tr("Active")}</Status>}{r.steps_left > 0 && <Status tone="info">{r.steps_left === 1 ? tr("1 step left") : tr("{0} steps left", r.steps_left)}</Status>}</span></Td></tr>)}</tbody></TableWrap>
      {rows.length === 0 && <p className="mt-2 text-sm text-muted">{tr("Nobody matches.")}</p>}
    </>
  );
}
