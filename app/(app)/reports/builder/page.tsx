import { loadLocale, pageTitle, tr, trMessage } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { DATASETS, columnCatalog, validateSpec, MAX_COLUMNS, type ColType, type Grouping, type ReportSpec } from "@/lib/rules/report-builder";
import { resolveDataset, runSpec } from "@/lib/reports-custom";
import { saveCustomReport } from "../custom-actions";
import { Bars } from "@/components/charts/Bars";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, TableWrap, Td, Th } from "@/components/ui";
import { titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Report builder");
type SP = { dataset?: string; col?: string | string[]; status?: string; from?: string; to?: string; sort?: string; dir?: string; go?: string; err?: string; by?: string; measure?: string; of?: string };
const CHART_MAX = 20;

export default async function Builder({ searchParams }: { searchParams: Promise<SP> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "reports", { what: tr("reports") }); if (denied) return denied;
  const sp = await searchParams; const d = (await asUser(ctx.user.id, (db) => resolveDataset(db, ctx.companyId, sp.dataset ?? "tasks"))) ?? { def: DATASETS.tasks!, custom: [] };
  const dataset = d.def === DATASETS.tasks ? "tasks" : sp.dataset!, def = d.def, canExport = ctx.has("export", def.resource);
  const cols = sp.col === undefined ? [] : Array.isArray(sp.col) ? sp.col : [sp.col], catalog = columnCatalog(dataset, d.custom, def);
  const group: Grouping | undefined = sp.by ? { by: sp.by, measure: (sp.measure || "count") as Grouping["measure"], of: sp.of || undefined } : undefined;
  const spec: ReportSpec = { dataset, columns: cols, filters: { status: sp.status || undefined, from: sp.from || undefined, to: sp.to || undefined }, sort: sp.sort || undefined, desc: sp.dir === "desc", group };
  const problem = sp.go ? validateSpec(spec, d.custom, def) : null;
  const preview = sp.go && !problem && canExport ? await runSpec(ctx.user.id, ctx.companyId, spec, group ? 200 : 25) : null;
  const choices = [...Object.entries(DATASETS).map(([k, v]) => ({ k, label: tr(v.label), resource: v.resource })), ...ctx.recordTypes.map((t) => ({ k: `record:${t.slug}`, label: t.plural, resource: "records" as const }))].filter((c) => ctx.has("export", c.resource));
  const cur = (n: number) => n.toLocaleString("en", { style: "currency", currency: ctx.company.currency }), num = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
  const show = (v: unknown, t: ColType) => v === null || v === undefined || v === "" ? "—" : v instanceof Date ? v.toISOString().slice(0, 16).replace("T", " ") : t === "money" ? cur(Number(v)) : t === "number" ? num(Number(v)) : String(v);
  const isTime = group && preview && (catalog.find((c) => c.id === group.by)?.type === "date" || group.by === "period");
  const points = group && preview ? preview.rows.map((r) => ({ label: String(r[0]), value: Number(r[1] ?? 0) })) : [], drawn = isTime ? points.slice(-CHART_MAX) : points.slice(0, CHART_MAX);
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/reports" className="text-brand underline">{tr("Reports")}</Link> / {tr("Builder")}</nav>
      <PageHeader title={tr("Report builder")} description={tr("Choose what to report on, then list rows with the columns you pick, or total them up by group with a chart. Preview it, then save it to reuse, download or schedule.")} />
      <Flash err={sp.err ?? problem ?? undefined} />
      <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label={tr("Report about")}>
        {choices.map((c) => <Link key={c.k} href={`/reports/builder?dataset=${encodeURIComponent(c.k)}`} aria-current={c.k === dataset ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${c.k === dataset ? "border-brand bg-brand-soft font-medium" : "border-line"}`}>{c.label}</Link>)}
      </div>
      {!canExport ? <Panel title={tr("No access")}><p className="text-sm">{tr("You don't have permission to export {0}.", tr(def.label).toLowerCase())}</p></Panel> : (
        <FormCard title={tr("{0} report", tr(def.label))}>
          <form method="get" action="/reports/builder" role="search" className="space-y-2">
            <input type="hidden" name="dataset" value={dataset} /><input type="hidden" name="go" value="1" />
            <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Columns")} <span className="font-normal text-muted">{tr("(up to {0})", MAX_COLUMNS)}</span></legend>
              <div className="grid gap-x-3 sm:grid-cols-2">{catalog.map((c) => <label key={c.id} className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="col" value={c.id} defaultChecked={cols.includes(c.id)} className="h-2 w-2" />{tr(c.label)}</label>)}</div></fieldset>
            <fieldset className="rounded-md border border-line p-2"><legend className="px-0.5 text-sm font-medium">{tr("Or total by group, with a chart")}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <Select label={tr("Group by")} name="by" placeholder={tr("Don't group")} options={catalog.filter((c) => c.type !== "number" && c.type !== "money").map((c) => ({ value: c.id, label: c.type === "date" ? tr("{0} (month)", tr(c.label)) : tr(c.label) }))} defaultValue={sp.by ?? ""} />
                <Select label={tr("Measure")} name="measure" options={[{ value: "count", label: tr("Number of rows") }, { value: "sum", label: tr("Total of") }, { value: "avg", label: tr("Average of") }]} defaultValue={sp.measure ?? "count"} />
                <Select label={tr("Number")} name="of" placeholder={catalog.some((c) => c.type === "number" || c.type === "money") ? tr("Only for total or average") : tr("None in this report")} options={catalog.filter((c) => c.type === "number" || c.type === "money").map((c) => ({ value: c.id, label: tr(c.label) }))} defaultValue={sp.of ?? ""} />
              </div></fieldset>
            <div className="grid gap-2 sm:grid-cols-3">
              {def.statuses.length > 0 && <Select label={tr("Only show status")} name="status" placeholder={tr("Any")} options={def.statuses.map((s) => ({ value: s, label: tr(titleCase(s)) }))} defaultValue={sp.status ?? ""} />}
              <Field label={tr("From (date added)")} name="from" type="date" defaultValue={sp.from ?? ""} /><Field label={tr("To¦date")} name="to" type="date" defaultValue={sp.to ?? ""} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Select label={tr("Sort by")} name="sort" placeholder={tr("Newest first")} options={catalog.map((c) => ({ value: c.id, label: tr(c.label) }))} defaultValue={sp.sort ?? ""} />
              <Select label={tr("Order¦sort")} name="dir" options={[{ value: "asc", label: tr("Ascending") }, { value: "desc", label: tr("Descending") }]} defaultValue={sp.dir ?? "asc"} />
            </div>
            <SubmitButton pending={tr("Running…")}>{tr("Preview")}</SubmitButton>
          </form>
        </FormCard>)}
      {preview && (
        <div className="mt-3 space-y-3">
          {group && drawn.length > 0 && <Panel><Bars title={tr("{0} by {1}", trMessage(preview.headers[1]!), trMessage(preview.headers[0]!).toLowerCase())} rows={drawn} time={!!isTime} format={preview.types[1] === "money" ? cur : num} />{points.length > drawn.length && <p className="mt-1 text-xs text-muted">{tr("The chart shows {0} {1} of {2} groups. The table has them all.", isTime ? tr("the latest") : tr("the largest"), CHART_MAX, points.length)}</p>}</Panel>}
          <Panel title={group ? tr("Totals") : tr("Preview (first {0} rows)", Math.min(25, preview.rows.length))}>
            {preview.rows.length === 0 ? <p className="text-sm text-muted">{tr("Nothing matches these filters.")}</p> : (
              <TableWrap label={tr("Report preview")}><thead><tr>{preview.headers.map((h, i) => <Th key={h} num={preview.types[i] === "number" || preview.types[i] === "money"}>{trMessage(h)}</Th>)}</tr></thead>
                <tbody>{preview.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <Td key={j} num={preview.types[j] === "number" || preview.types[j] === "money"}>{show(v, preview.types[j]!)}</Td>)}</tr>)}</tbody></TableWrap>)}
          </Panel>
          {ctx.has("create", "reports") && (
            <FormCard title={tr("Save this report")}>
              <form action={saveCustomReport} className="space-y-2">
                <input type="hidden" name="dataset" value={dataset} />{spec.columns.map((c) => <input key={c} type="hidden" name="col" value={c} />)}
                {Object.entries({ status: sp.status, from: sp.from, to: sp.to, sort: sp.sort, dir: sp.dir, by: sp.by, measure: sp.measure, of: sp.of }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v ?? ""} />)}
                <Field label={tr("Report name")} name="name" required maxLength={80} /><SubmitButton pending={tr("Saving…")}>{tr("Save report")}</SubmitButton>
              </form>
            </FormCard>)}
        </div>)}
    </>
  );
}
