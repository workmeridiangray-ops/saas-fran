import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { STAGE } from "@/lib/rules/incident";

export const generateMetadata = pageTitle("Major incidents");

export default async function Incidents() {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { module: "tickets", what: tr("incidents") }); if (denied) return denied;
  const rows = await asUser(ctx.user.id, (db) => db.q<{ ticket_id: string; title: string; stage: string; n: number; declared_at: string; ended_at: string | null; lead: string | null }>("select m.ticket_id, m.title, m.stage, cardinality(m.branch_ids) n, m.declared_at, m.ended_at, coalesce(nullif(p.display_name,''), p.email) lead from major_incidents m left join profiles p on p.id = m.lead_id where m.company_id = $1 order by m.ended_at desc nulls first, m.declared_at desc limit 200", [ctx.companyId]));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/tickets" className="text-brand underline">{tr("Tickets")}</Link> / {tr("Major incidents")}</nav>
      <PageHeader title={tr("Major incidents")} description={tr("Serious problems that affect several people or branches, with one page to follow each.")} />
      {rows.length === 0 ? <StateMessage title={tr("No major incidents")}>{tr("Open a ticket and choose “Declare a major incident” when something serious happens.")}</StateMessage> : (
        <TableWrap label={tr("Major incidents")}><thead><tr><Th>{tr("Incident")}</Th><Th num>{tr("Branches")}</Th><Th>{tr("Led by")}</Th><Th>{tr("Started")}</Th><Th>{tr("Ended")}</Th><Th>{tr("Status")}</Th></tr></thead>
          <tbody>{rows.map((m) => <tr key={m.ticket_id}><Td><Link className="font-medium text-brand" href={`/tickets/incidents/${m.ticket_id}`}>{m.title}</Link></Td><Td num>{m.n}</Td><Td>{m.lead ?? "—"}</Td><Td>{fmtDateTime(m.declared_at, ctx.company.timezone)}</Td><Td>{m.ended_at ? fmtDateTime(m.ended_at, ctx.company.timezone) : "—"}</Td><Td><Status tone={m.stage === "over" ? "ok" : m.stage === "watching" ? "warn" : "danger"}>{tr(STAGE[m.stage]!)}</Status></Td></tr>)}</tbody></TableWrap>)}
    </>
  );
}
