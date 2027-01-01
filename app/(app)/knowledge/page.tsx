import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Knowledge");
const TONE: Record<string, Tone> = { draft: "neutral", in_review: "info", published: "ok", archived: "neutral" };

export default async function Knowledge({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "documents", { module: "documents", what: tr("knowledge") }); if (denied) return denied;
  const { q = "", page, ok, err } = await searchParams, pg = pageOf(page);
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; title: string; kind: string; status: string; current_version: number; limited: boolean; expires_on: string | null; acked: string; total: string; mine: boolean }>(
    `select d.id, d.title, d.kind, d.status, d.current_version, d.expires_on, cardinality(d.branch_ids) + cardinality(d.role_ids) > 0 limited,
            (select count(*) from acknowledgements a where a.document_id = d.id and a.version = d.current_version) acked,
            (select count(*) from public.document_people(d.id)) total,
            exists (select 1 from acknowledgements a where a.document_id = d.id and a.version = d.current_version and a.user_id = $2) mine
       from documents d where d.company_id = $1 and ($3 = '' or d.title ilike '%'||$3||'%') order by (d.status = 'archived'), d.title, d.id ${pg.sql}`, [ctx.companyId, ctx.user.id, q]));
  const canWrite = ctx.has("create", "documents");
  const more = trim(rows);
  return (
    <>
      <PageHeader title={tr("Knowledge")} description={tr("SOPs, policies and templates, with versions and read-and-acknowledge tracking.")} actions={canWrite ? <ButtonLink href="/knowledge/new" variant="primary">{tr("New document")}</ButtonLink> : undefined} />
      <Flash ok={ok} err={err} />
      <form role="search" aria-label={tr("Search documents")} className="mb-2 flex items-end gap-1"><div><label htmlFor="q" className="mb-0.5 block text-xs font-medium text-muted">{tr("Search")}</label><input id="q" name="q" defaultValue={q} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm" /></div><button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Search")}</button></form>
      {rows.length === 0 ? <StateMessage title={q ? tr("No documents match") : tr("No documents yet")} actions={canWrite ? <ButtonLink href="/knowledge/new" variant="primary">{tr("Write the first SOP")}</ButtonLink> : undefined}>{tr("Publish a standard operating procedure and track who has read it.")}</StateMessage> : (
        <TableWrap label={tr("Documents")}><thead><tr><Th>{tr("Document")}</Th><Th>{tr("Type")}</Th><Th>{tr("Version")}</Th><Th>{tr("Status")}</Th><Th num>{tr("Acknowledged")}</Th><Th>{tr("Review by")}</Th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><Td><Link className="font-medium text-brand" href={`/knowledge/${r.id}`}>{r.title}</Link>{r.limited && <span className="block text-xs text-muted">{tr("For some branches or roles")}</span>}{r.status === "published" && !r.mine && <> <Status tone="warn">{tr("Read & confirm")}</Status></>}</Td><Td>{tr(titleCase(r.kind))}</Td><Td>v{r.current_version}</Td><Td><Status tone={TONE[r.status] ?? "neutral"}>{tr(titleCase(r.status))}</Status></Td><Td num>{r.status === "published" ? tr("{0} of {1}", r.acked, r.total) : "—"}</Td><Td>{r.expires_on ? fmtDate(r.expires_on) : "—"}</Td></tr>)}</tbody></TableWrap>)}
      <Pages path="/knowledge" keep={{ q }} n={pg.n} shown={rows.length} more={more} />
    </>
  );
}
