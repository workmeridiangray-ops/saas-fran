import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";

export const generateMetadata = pageTitle("Customer feedback");
export default async function Surveys({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { module: "marketing", what: tr("customer feedback") }); if (denied) return denied;
  const { ok, err } = await searchParams, canAdd = ctx.has("create", "marketing"), add = canAdd ? <ButtonLink href="/surveys/new" variant="primary">{tr("New survey")}</ButtonLink> : undefined;
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string; status: string; n: number; avg: string | null; waiting: number; branches: number }>(`select s.id, s.name, s.status, x.*, (select count(*)::int from survey_links l where l.survey_id = s.id) branches from surveys s
    left join lateral (select count(*)::int n, round(avg(r.score), 1) avg, count(*) filter (where r.needs_reply and r.resolved_at is null)::int waiting from survey_responses r where r.survey_id = s.id) x on true where s.company_id = $1 order by s.created_at desc limit 200`, [ctx.companyId]));
  return (
    <>
      <PageHeader title={tr("Customer feedback")} description={tr("What customers say about each branch, and what was done about it.")} actions={add} /><Flash ok={ok} err={err} />
      {rows.length === 0 ? <StateMessage title={tr("No surveys yet")} actions={add}>{tr("Ask customers one question and up to five more. A low score goes to the branch manager at once.")}</StateMessage> : (
        <TableWrap label={tr("Surveys")}><thead><tr><Th>{tr("Survey")}</Th><Th>{tr("Status")}</Th><Th num>{tr("Branches")}</Th><Th num>{tr("Answers")}</Th><Th num>{tr("Average score")}</Th><Th num>{tr("To follow up")}</Th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><Td><Link href={`/surveys/${r.id}`} className="font-medium text-brand">{r.name}</Link></Td><Td><Status tone={r.status === "open" ? "ok" : "neutral"}>{r.status === "open" ? tr("Open") : r.status === "draft" ? tr("Draft") : tr("Closed")}</Status></Td><Td num>{r.branches}</Td><Td num>{r.n}</Td><Td num>{r.avg === null ? "—" : Number(r.avg).toFixed(1)}</Td><Td num>{r.waiting > 0 ? <Link href={`/surveys/${r.id}?tab=follow`} className="font-medium text-brand">{r.waiting}</Link> : "0"}</Td></tr>)}</tbody></TableWrap>)}
    </>);
}
