import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { FormCard } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui";
import { IMPORTS, MAX_ROWS, type ImportKind } from "@/lib/rules/import";
import { ImportForm } from "./ImportForm";

export const generateMetadata = pageTitle("Import");

export default async function Import({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(), asked = (await searchParams).kind, kind: ImportKind = asked === "suppliers" || asked === "items" ? asked : "branches";
  const denied = kind === "branches" ? guard(ctx, "branches", { action: "create", what: tr("adding branches") }) : guard(ctx, "purchasing", { action: "create", module: "purchasing", what: tr("purchasing") }); if (denied) return denied;
  const spec = IMPORTS[kind], LABEL: Record<ImportKind, string> = { branches: tr("Branches"), suppliers: tr("Suppliers"), items: tr("Catalogue items") };
  return (
    <>
      <PageHeader title={tr("Import")} description={tr("Bring in a list from a spreadsheet. You see what will happen before anything is saved.")} />
      <nav aria-label={tr("What to import")} className="mb-2 flex flex-wrap gap-1">{(Object.keys(IMPORTS) as ImportKind[]).filter((k) => (k === "branches" ? ctx.has("create", "branches") : ctx.has("create", "purchasing") && ctx.modules.includes("purchasing"))).map((k) => <Link key={k} href={`/import?kind=${k}`} aria-current={k === kind ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${k === kind ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{LABEL[k]}</Link>)}</nav>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <FormCard title={LABEL[kind]}><ImportForm key={kind} kind={kind} back={kind === "branches" ? "/branches" : "/purchasing?tab=suppliers"} example={`${spec.columns.map((c) => c.label).join(",")}\n${spec.example.join(",")}`} /></FormCard>
        <Panel title={tr("What the file needs")}>
          <p className="text-sm">{tr("The first row holds the column names, in any order. At most {0} rows at a time.", MAX_ROWS)}</p>
          <ul className="mt-1 space-y-0.5 text-sm">{spec.columns.map((c, i) => <li key={c.key}><span className="font-medium">{tr(c.label)}</span> <span className="text-muted">({c.required ? tr("needed") : tr("optional")}; {tr("for example {0}", spec.example[i])})</span></li>)}</ul>
          <p className="mt-1 text-sm text-muted">{kind === "branches" ? tr("Branches are added as open and company-owned. Set a brand, region or partner on each branch afterwards.") : kind === "items" ? tr("Import suppliers first. Prices are in {0}.", ctx.company.currency) : tr("Suppliers are added as approved.")}</p>
          <p className="mt-1 text-sm text-muted">{tr("Rows that match something you already have are skipped, so it's safe to import the same file twice.")}</p>
        </Panel>
      </div>
    </>
  );
}
