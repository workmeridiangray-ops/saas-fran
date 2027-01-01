import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { gate } from "../data";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { FLOW, STAGE, type Kind } from "@/lib/rules/industry";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Jobs");
export default async function Jobs({ searchParams }: { searchParams: Promise<{ kind?: string; stage?: string; page?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const { ctx, denied } = await gate("jobs"); if (denied) return denied; const { ok, err, ...sp } = await searchParams, kind: Kind = sp.kind === "service" ? "service" : "print", print = kind === "print", stage = [...FLOW[kind], "cancelled"].includes(sp.stage ?? "") ? sp.stage! : null, pg = pageOf(sp.page);
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; number: string; title: string; customer: string; branch: string; stage: string; artwork: string; due_at: string | null; who: string | null; parent: string | null; late: boolean }>(`select j.id, j.number, j.title, j.customer, b.name branch, j.stage, j.artwork, j.due_at, coalesce(nullif(p.display_name,''), p.email) who, x.number parent, j.due_at < now() and j.stage not in ('ready','collected','done','cancelled') late from jobs j join public.industry_branches($1) b on b.id = j.branch_id left join profiles p on p.id = j.assignee_id left join jobs x on x.id = j.parent_id where j.company_id = $1 and j.kind = $2 and ($3::text is null or j.stage = $3) order by (j.finished_at is not null or j.stage = 'cancelled'), j.due_at nulls last, j.created_at desc ${pg.sql}`, [ctx.companyId, kind, stage]));
  const tab = (s: string | null, l: string) => <Link key={l} href={`/industry/jobs?kind=${kind}${s ? `&stage=${s}` : ""}`} aria-current={stage === s ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${stage === s ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const more = trim(rows);
  return (
    <><nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/industry" className="text-brand underline">{tr("Industry tools")}</Link> / {print ? tr("Print jobs") : tr("Service jobs")}</nav>
      <PageHeader title={print ? tr("Print jobs") : tr("Service jobs")} description={print ? tr("Artwork is approved before anything is printed, and every collection is signed for by name.") : tr("Assign a technician, work through the checklist, attach evidence, and the warranty starts when the job is done.")} actions={ctx.has("create", "industry") ? <ButtonLink href={`/industry/jobs/new?kind=${kind}`} variant="primary">{tr("New job")}</ButtonLink> : undefined} /><Flash ok={ok} err={err} />
      <div className="mb-2 flex flex-wrap gap-1">{tab(null, tr("All"))}{FLOW[kind].map((s) => tab(s, tr(STAGE[s]!)))}{tab("cancelled", tr("Cancelled"))}</div>
      {rows.length === 0 ? <StateMessage title={tr("No jobs here")}>{tr("Add a job when a customer orders {0}.", print ? tr("print") : tr("a visit"))}</StateMessage> : <TableWrap label={tr("Jobs")}><thead><tr><Th>{tr("Job")}</Th><Th>{tr("Customer")}</Th><Th>{tr("Branch")}</Th><Th>{print ? tr("Due") : tr("Appointment")}</Th><Th>{print ? tr("Artwork") : tr("Technician")}</Th><Th>{tr("Stage")}</Th></tr></thead><tbody>{rows.map((j) => <tr key={j.id}><Td><Link className="font-medium text-brand" href={`/industry/jobs/${j.id}`}>{j.number}</Link><span className="block text-xs text-muted">{j.title}{j.parent ? tr(" · redo of {0}", j.parent) : ""}</span></Td><Td>{j.customer}</Td><Td>{j.branch}</Td><Td>{j.due_at ? fmtDateTime(j.due_at, ctx.company.timezone) : "—"}{j.late && <> <Status tone="danger">{tr("Late")}</Status></>}</Td><Td>{print ? <Status tone={j.artwork === "approved" ? "ok" : j.artwork === "rejected" ? "danger" : "warn"}>{j.artwork === "approved" ? tr("Approved") : j.artwork === "rejected" ? tr("Sent back") : tr("To check")}</Status> : j.who ?? tr("Nobody yet")}</Td><Td><Status tone={j.stage === "collected" || j.stage === "done" ? "ok" : j.stage === "cancelled" ? "neutral" : "info"}>{tr(STAGE[j.stage])}</Status></Td></tr>)}</tbody></TableWrap>}      <Pages path="/industry/jobs" keep={{ kind: sp.kind, stage: sp.stage }} n={pg.n} shown={rows.length} more={more} />
    </>
  );
}
