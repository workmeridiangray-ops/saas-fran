import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader, Panel, StateMessage, TableWrap, Td, Th } from "@/components/ui";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { accountingRows, asked } from "@/lib/accounting";
import { ACCOUNTS, POSTING, type EntryKind } from "@/lib/rules/accounting";
import { period, type PeriodKey } from "@/lib/rules/fiscal";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, todayIn } from "@/lib/format";
import { saveCodes } from "../actions";

export const generateMetadata = pageTitle("Accounting export");

export default async function Accounting({ searchParams }: { searchParams: Promise<{ from?: string; until?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "royalties", { action: "export", module: "royalties", what: tr("the accounting export") }); if (denied) return denied;
  const sp = await searchParams, today = todayIn(ctx.company.timezone), at = (k: PeriodKey) => asked(null, null, period(k, today, ctx.company.yearStarts)), p = asked(sp.from, sp.until, period("last_month", today));
  const d = await asUser(ctx.user.id, async (db) => ({ ...(await accountingRows(db, ctx, p.from, p.to)), codes: await db.q<{ key: string; code: string }>("select key, code from account_codes where company_id = $1", [ctx.companyId]) }));
  const m = (n: number) => formatMinor(n, ctx.company.currency), kinds = (Object.keys(POSTING) as EntryKind[]).map((k) => ({ k, list: d.entries.filter((e) => e.kind === k) })).filter((x) => x.list.length > 0), may = ctx.has("configure", "royalties");
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/royalties" className="text-brand underline">{tr("Sales & royalties")}</Link> / {tr("Accounting export")}</nav>
      <PageHeader title={tr("Accounting export")} description={tr("Sales of your own branches, royalties, credit notes and supplier invoices as balanced journal lines for your accountant or accounting package.")} /><Flash ok={sp.ok} err={sp.err} />
      <div className="mb-1 flex flex-wrap gap-1">{([["last_month", tr("Last month")], ["quarter", tr("Last three full months")], ["year", tr("This financial year")], ["last_year", tr("Last financial year")]] as const).map(([k, l]) => { const r = at(k); return <Link key={k} href={`/royalties/accounting?from=${r.from}&until=${r.until}`} aria-current={r.from === p.from && r.until === p.until ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${r.from === p.from && r.until === p.until ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>; })}</div>
      <form className="mb-3 flex flex-wrap items-end gap-1"><div className="w-[11rem]"><Field label={tr("From")} name="from" type="date" defaultValue={p.from} required /></div><div className="w-[11rem]"><Field label={tr("Until")} name="until" type="date" defaultValue={p.until} required /></div><button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Apply")}</button></form>
      <div className="grid items-start gap-3 2xl:grid-cols-[2fr_1fr]">
        {kinds.length === 0 ? <StateMessage title={tr("Nothing in these days")}>{tr("Choose other dates. Months of sales count on their last day.")}</StateMessage> : (
          <Panel title={tr("{0} to {1}", fmtDate(p.from, "UTC"), fmtDate(p.until, "UTC"))}><TableWrap label={tr("What is in the file")}><thead><tr><Th>{tr("Type")}</Th><Th num>{tr("Records")}</Th><Th num>{tr("Amount")}</Th><Th>{tr("Debit")}</Th><Th>{tr("Credit")}</Th></tr></thead>
            <tbody>{kinds.map(({ k, list }) => <tr key={k}><Td>{tr(POSTING[k].label)}</Td><Td num>{list.length}</Td><Td num>{m(list.reduce((n, e) => n + e.amount, 0))}</Td><Td>{tr(ACCOUNTS[POSTING[k].debit])}</Td><Td>{tr(ACCOUNTS[POSTING[k].credit])}</Td></tr>)}</tbody></TableWrap>
            <div className="mt-2"><ButtonLink variant="primary" href={`/api/accounting?from=${p.from}&until=${p.until}`}>{tr("Download CSV")}</ButtonLink></div>
            <p className="mt-1 text-xs text-muted">{tr("Amounts are as recorded, with no tax split out. Pay has its own file under Payroll. The same days downloaded twice give the same lines, so import each period once.")}</p></Panel>)}
        <FormCard title={tr("Your account codes")}><form action={saveCodes} className="space-y-1.5"><p className="text-sm text-muted">{tr("Use the codes from your own books. Leave one empty and the file shows only the account's name.")}</p>
          <fieldset disabled={!may} className="grid gap-1.5 sm:grid-cols-2">{Object.entries(ACCOUNTS).map(([k, l]) => <Field key={k} label={tr(l)} name={k} maxLength={30} defaultValue={d.codes.find((x) => x.key === k)?.code ?? ""} />)}</fieldset>{may && <SubmitButton>{tr("Save codes")}</SubmitButton>}</form></FormCard>
      </div>
    </>
  );
}
