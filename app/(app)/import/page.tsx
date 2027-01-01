import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { FormCard } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui";
import { NEEDS } from "@/lib/import-access";
import { IMPORTS, MAX_PEOPLE, MAX_ROWS, type ImportKind } from "@/lib/rules/import";
import { ImportForm } from "./ImportForm";

export const generateMetadata = pageTitle("Import");

export default async function Import({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(), asked = (await searchParams).kind ?? "", kind: ImportKind = Object.hasOwn(IMPORTS, asked) ? (asked as ImportKind) : "branches", need = NEEDS[kind];
  const LABEL: Record<ImportKind, string> = { branches: tr("Branches"), people: tr("People"), suppliers: tr("Suppliers"), items: tr("Catalogue items"), counts: tr("Stock counts"), sales: tr("Past sales"), daily: tr("Daily sales") };
  const denied = guard(ctx, need.resource, { action: "create", module: need.module, what: kind === "branches" ? tr("adding branches") : LABEL[kind].toLowerCase() }); if (denied) return denied;
  const spec = IMPORTS[kind], most = kind === "people" ? MAX_PEOPLE : MAX_ROWS;
  const NOTE: Record<ImportKind, string> = {
    branches: tr("Branches are added as open and company-owned. Set a brand, region or partner on each branch afterwards."), people: tr("Each person is emailed an invitation that works for 7 days. Leave the branch codes empty to give access to the whole company, or put a space between several."),
    suppliers: tr("Suppliers are added as approved."), items: tr("Import suppliers first. Prices are in {0}.", ctx.company.currency), counts: tr("Each row sets what a branch holds of an item, and the difference is recorded as a count."), sales: tr("One row for each branch and month. Amounts are in {0}. A month that has been closed can't be added to.", ctx.company.currency),
    daily: tr("One row for each branch and day, as your till or point-of-sale system exports it. Amounts are in {0}. Where the money doesn't match the sales, say why in the note.", ctx.company.currency) };
  return (
    <>
      <PageHeader title={tr("Import")} description={tr("Bring in a list from a spreadsheet. You see what will happen before anything is saved.")} />
      <nav aria-label={tr("What to import")} className="mb-2 flex flex-wrap gap-1">{(Object.keys(IMPORTS) as ImportKind[]).filter((k) => ctx.has("create", NEEDS[k].resource) && (!NEEDS[k].module || ctx.modules.includes(NEEDS[k].module!))).map((k) => <Link key={k} href={`/import?kind=${k}`} aria-current={k === kind ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${k === kind ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{LABEL[k]}</Link>)}</nav>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <FormCard title={LABEL[kind]}><ImportForm key={kind} kind={kind} back={need.back} example={`${spec.columns.map((c) => c.label).join(",")}\n${spec.example.join(",")}`} /></FormCard>
        <Panel title={tr("What the file needs")}>
          <p className="text-sm">{tr("The first row holds the column names, in any order. At most {0} rows at a time.", most)}</p>
          <ul className="mt-1 space-y-0.5 text-sm">{spec.columns.map((c, i) => <li key={c.key}><span className="font-medium">{tr(c.label)}</span> <span className="text-muted">({c.required ? tr("needed") : tr("optional")}{spec.example[i] && `; ${tr("for example {0}", spec.example[i])}`})</span></li>)}</ul>
          <p className="mt-1 text-sm text-muted">{NOTE[kind]}</p>
          <p className="mt-1 text-sm text-muted">{kind === "counts" ? tr("Importing the same counts twice changes nothing.") : tr("Rows that match something you already have are skipped, so it's safe to import the same file twice.")}</p>
        </Panel>
      </div>
    </>
  );
}
