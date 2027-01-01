import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader, SortTh, StateMessage, TableWrap, Td, Th } from "@/components/ui";
import { GROUPS, change, compare, measuresFor, sortRows, type By, type CompareRow } from "@/lib/compare";
import { PERIODS, isPeriod, period, type PeriodKey } from "@/lib/rules/fiscal";
import { formatMinor } from "@/lib/rules/money";
import { dateLocale, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Compare");

export default async function Compare({ searchParams }: { searchParams: Promise<{ by?: string; period?: string; sort?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "reports", { what: tr("reports") }); if (denied) return denied;
  const sp = await searchParams, by: By = Object.hasOwn(GROUPS, sp.by ?? "") ? (sp.by as By) : "branch", key: PeriodKey = isPeriod(sp.period ?? "") ? (sp.period as PeriodKey) : "last_month";
  const p = period(key, todayIn(ctx.company.timezone), ctx.company.yearStarts), cols = measuresFor(ctx, by), money = cols.some((c) => c.key === "sales");
  const sort = (sp.sort ?? "name").replace(/^-/, ""), down = (sp.sort ?? "").startsWith("-");
  const d = await asUser(ctx.user.id, async (db) => ({ rows: await compare(db, ctx, by, p), all: (await compare(db, ctx, "all", p))[0] }));
  const rows = sortRows(d.rows, sort, down), q = (o: Record<string, string>) => `/reports/compare?${new URLSearchParams({ by, period: key, ...(sp.sort && { sort: sp.sort }), ...o })}`;
  const last = (v: string) => { const t = new Date(`${v}T00:00:00Z`); t.setUTCDate(0); return t.toISOString(); }, mon = (v: string) => new Date(v.length === 10 ? `${v}T00:00:00Z` : v).toLocaleDateString(dateLocale(), { month: "short", year: "numeric", timeZone: "UTC" });
  const span = (a: string, b: string) => (mon(a) === mon(last(b)) ? mon(a) : `${mon(a)} – ${mon(last(b))}`);
  const show = (r: CompareRow, c: (typeof cols)[number]) => { const v = r[c.key]; return v === null ? "—" : c.kind === "money" ? formatMinor(v, ctx.company.currency) : c.kind === "percent" ? `${Math.round(v)}%` : c.kind === "stars" ? v.toFixed(1) : String(v); };
  const pct = (r: CompareRow) => { const c = change(r); return c === null ? "—" : <span className={c < 0 ? "text-danger" : "text-ok"}>{c > 0 ? "+" : c < 0 ? "−" : ""}{Math.abs(c).toFixed(1)}%</span>; };
  const href = (r: CompareRow) => (r.id === null ? null : by === "branch" ? `/branches/${r.id}` : `/branches?q=${encodeURIComponent(r.name ?? "")}`);
  const none = { branch: "", region: tr("No region"), brand: tr("No brand"), partner: "" }[by];
  const cells = (r: CompareRow) => cols.flatMap((c) => [<Td key={c.key} num>{show(r, c)}</Td>, ...(c.key === "before" ? [<Td key="change" num>{pct(r)}</Td>] : [])]);
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/reports" className="text-brand underline">{tr("Reports & exports")}</Link> / {tr("Compare")}</nav>
      <PageHeader title={tr("Compare")} description={money ? tr("{0}, against {1}.", span(p.from, p.to), span(p.beforeFrom, p.beforeTo)) : span(p.from, p.to)} actions={ctx.has("export", "reports") && <ButtonLink href={`/api/compare?${new URLSearchParams({ by, period: key })}`}>{tr("Download CSV")}</ButtonLink>} />
      <nav aria-label={tr("Compare by")} className="mb-2 flex flex-wrap gap-1">{(Object.keys(GROUPS) as By[]).filter((k) => k !== "partner" || ctx.company.operatingModel !== "company_owned" || ctx.modules.includes("franchise")).map((k) => <Link key={k} href={q({ by: k, sort: "name" })} aria-current={by === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${by === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{tr(GROUPS[k])}</Link>)}</nav>
      <form className="mb-2 flex items-end gap-1"><input type="hidden" name="by" value={by} />{sp.sort && <input type="hidden" name="sort" value={sp.sort} />}<div><label htmlFor="period" className="mb-0.5 block text-xs font-medium text-muted">{tr("Period")}</label><select id="period" name="period" defaultValue={key} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm">{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{tr(l)}</option>)}</select></div>
        <button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Apply")}</button></form>
      {rows.length === 0 ? <StateMessage title={tr("Nothing to compare yet")}>{by === "partner" ? tr("Link branches to a franchise partner to see partners side by side.") : tr("Add branches to see them side by side.")}</StateMessage> : (
        <TableWrap label={tr("Compare")}><thead><tr><SortTh k="name" sort={sp.sort ?? "name"} href={(s) => q({ sort: s })}>{tr({ branch: "Branch", region: "Region", brand: "Brand", partner: "Partner" }[by])}</SortTh>
          {cols.flatMap((c) => [<SortTh key={c.key} k={c.key} num first="-" sort={sp.sort ?? "name"} href={(s) => q({ sort: s })}>{tr(c.label)}</SortTh>, ...(c.key === "before" ? [<SortTh key="change" k="change" num first="-" sort={sp.sort ?? "name"} href={(s) => q({ sort: s })}>{tr("Change¦figure")}</SortTh>] : [])])}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id ?? "none"}><Td>{href(r) ? <Link className="font-medium text-brand" href={href(r)!}>{r.name}</Link> : <span className="text-muted">{none}</span>}</Td>{cells(r)}</tr>)}</tbody>
          {d.all && by !== "partner" && rows.length > 1 && <tfoot><tr className="bg-sunken font-semibold"><Td>{tr("All together")}</Td>{cells(d.all)}</tr></tfoot>}</TableWrap>)}
      <details className="mt-2 max-w-prose text-sm"><summary className="min-h-touch cursor-pointer content-center font-medium text-brand">{tr("What the columns mean")}</summary><dl className="grid gap-x-2 gap-y-0.5 sm:grid-cols-[10rem_1fr]">{cols.map((c) => <div key={c.key} className="contents"><dt className="font-medium">{tr(c.label)}</dt><dd className="mb-0.5 text-muted">{tr(c.meaning)}</dd></div>)}</dl></details>
    </>
  );
}
