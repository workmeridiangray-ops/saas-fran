import { Pages } from "@/components/ui/Pages";
import { pageOf, trim } from "@/lib/rules/table";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asService } from "@/lib/db";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { Flash } from "@/components/ui/flash";
import { HELP_STATUS, HELP_TONE } from "@/lib/support";
import { fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Support");

export default async function Queue({ searchParams }: { searchParams: Promise<{ show?: string; page?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const { show = "open", page, ok, err } = await searchParams, pg = pageOf(page);
  const rows = await asService((db) => db.q<{ id: string; number: string; subject: string; category: string; status: string; updated_at: string; company: string; company_id: string }>(`select r.id, r.number, r.subject, r.category, r.status, r.updated_at, c.name company, c.id company_id from support_requests r join companies c on c.id = r.company_id where ($1 = 'all' or r.status = 'open') order by case when r.status = 'open' then r.updated_at end nulls last, r.updated_at desc ${pg.sql}`, [show]));
  const tab = (k: string, l: string) => <Link href={`/platform/support?show=${k}`} aria-current={show === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${show === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const more = trim(rows);
  return (
    <>
      <PageHeader title={tr("Support")} description={tr("Help requests from customers, longest wait first.")} /><Flash ok={ok} err={err} /><div className="mb-2 flex gap-1">{tab("open", tr("To answer"))}{tab("all", tr("All"))}</div>
      {rows.length === 0 ? <StateMessage title={tr("Nothing to answer")}>{tr("New requests appear here and are emailed to support staff.")}</StateMessage> :
        <TableWrap label={tr("Help requests")}><thead><tr><Th>{tr("Request")}</Th><Th>{tr("Company")}</Th><Th>{tr("About")}</Th><Th>{tr("Last message")}</Th><Th>{tr("Status")}</Th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><Td><Link className="font-medium text-brand" href={`/platform/support/${r.id}`}>#{r.number} {r.subject}</Link></Td><Td><Link className="text-brand" href={`/platform/companies/${r.company_id}`}>{r.company}</Link></Td><Td>{tr(titleCase(r.category))}</Td><Td>{fmtDateTime(r.updated_at)}</Td><Td><Status tone={HELP_TONE[r.status]!}>{tr(HELP_STATUS[r.status]!)}</Status></Td></tr>)}</tbody></TableWrap>}
      <Pages path="/platform/support" keep={{ show }} n={pg.n} shown={rows.length} more={more} />
    </>
  );
}
