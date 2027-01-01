import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { loadType } from "../data";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export default async function RecordList({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<{ ok?: string; err?: string; status?: string; page?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "records", { what: tr("records") }); if (denied) return denied;
  const { type } = await params; const { ok, err, status, page } = await searchParams, pg = pageOf(page);
  const d = await asUser(ctx.user.id, async (db) => {
    const t = await loadType(db, ctx.companyId, type); if (!t) return null;
    const rows = await db.q<{ id: string; number: string; title: string; status: string; branch: string | null; created_at: string }>(
      `select r.id, r.number, r.title, r.status, b.name branch, r.created_at from records r left join branches b on b.id = r.branch_id where r.record_type_id = $1 and ($2::text is null or r.status = $2) order by r.created_at desc ${pg.sql}`, [t.id, status || null]);
    return { t, rows };
  });
  if (!d) notFound();
  const { t, rows } = d, more = trim(rows);
  return (
    <>
      <PageHeader title={t.plural} description={`${t.statuses.join(" → ")}`} actions={ctx.has("create", "records") && !t.archived ? <ButtonLink href={`/records/${t.slug}/new`}>{tr("Add {0}", t.singular.toLowerCase())}</ButtonLink> : undefined} />
      <Flash ok={ok} err={err} />
      <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label={tr("Filter by status")}>
        <Link href={`/records/${t.slug}`} aria-current={!status ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${!status ? "border-brand bg-brand-soft font-medium" : "border-line"}`}>{tr("All")}</Link>
        {t.statuses.map((s) => <Link key={s} href={`/records/${t.slug}?status=${encodeURIComponent(s)}`} aria-current={status === s ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${status === s ? "border-brand bg-brand-soft font-medium" : "border-line"}`}>{s}</Link>)}
      </div>
      {rows.length === 0 ? <StateMessage title={tr("No {0} yet", t.plural.toLowerCase())}>{t.archived ? tr("This record type is archived.") : tr("Add the first {0}.", t.singular.toLowerCase())}</StateMessage> : (
        <TableWrap label={t.plural}><thead><tr><Th>{tr("Number")}</Th><Th>{tr("Title")}</Th><Th>{tr("Status")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Added")}</Th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><Td>{r.number}</Td><Td><Link className="font-medium text-brand" href={`/records/${t.slug}/${r.id}`}>{r.title}</Link></Td><Td><Status tone="info">{r.status}</Status></Td><Td>{r.branch ?? "—"}</Td><Td>{fmtDateTime(r.created_at, ctx.company.timezone)}</Td></tr>)}</tbody></TableWrap>)}
      <Pages path={`/records/${t.slug}`} keep={{ status }} n={pg.n} shown={rows.length} more={more} />
    </>
  );
}
