import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Training sessions");

export default async function Sessions({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { module: "training", what: tr("training") }); if (denied) return denied;
  const { ok, err } = await searchParams; const plan = ctx.has("assign", "training");
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; title: string; starts_at: string; branch: string | null; timezone: string | null; status: string; people: number; came: number }>("select s.id, s.title, s.starts_at, b.name branch, b.timezone, s.status, (select count(*)::int from session_people p where p.session_id = s.id) people, (select count(*)::int from session_people p where p.session_id = s.id and p.status = 'attended') came from training_sessions s left join branches b on b.id = s.branch_id where s.company_id = $1 order by (s.status = 'planned') desc, s.starts_at desc limit 200", [ctx.companyId]));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training" className="text-brand underline">{tr("Training")}</Link> / {tr("Sessions")}</nav>
      <PageHeader title={tr("Training sessions")} description={tr("Training held in person, with a record of who came.")} actions={plan ? <ButtonLink href="/training/sessions/new" variant="primary">{tr("Plan a session")}</ButtonLink> : undefined} /><Flash ok={ok} err={err} />
      {rows.length === 0 ? <StateMessage title={tr("No sessions yet")}>{tr("Plan a session, invite people, and record who came.")}</StateMessage> : (
        <TableWrap label={tr("Training sessions")}><thead><tr><Th>{tr("Session")}</Th><Th>{tr("When")}</Th><Th>{tr("Branch")}</Th><Th num>{tr("Came")}</Th><Th>{tr("Status")}</Th></tr></thead><tbody>{rows.map((s) => <tr key={s.id}><Td><Link className="font-medium text-brand" href={`/training/sessions/${s.id}`}>{s.title}</Link></Td><Td>{fmtDateTime(s.starts_at, s.timezone ?? ctx.company.timezone)}</Td><Td>{s.branch ?? tr("Company-wide")}</Td><Td num>{s.status === "held" ? tr("{0} of {1}", s.came, s.people) : "—"}</Td><Td><Status tone={s.status === "held" ? "ok" : s.status === "planned" ? "info" : "neutral"}>{s.status === "held" ? tr("Held") : s.status === "planned" ? tr("Planned") : tr("Cancelled")}</Status></Td></tr>)}</tbody></TableWrap>)}
    </>
  );
}
