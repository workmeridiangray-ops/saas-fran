import { inPlace, placeOf, placeOptions } from "@/lib/data/place";
import { PlaceSelect } from "@/components/ui/PlaceSelect";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { Search } from "lucide-react";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Flash } from "@/components/ui/flash";
import { Button, ButtonLink, PageHeader, SortTh, StateMessage, Status, TableWrap, Td, type Tone } from "@/components/ui";
import { Columns } from "@/components/ui/Columns";
import { hidden, orderBy, pageOf, trim } from "@/lib/rules/table";
import { Pages } from "@/components/ui/Pages";
import { SavedViews } from "@/components/ui/SavedViews";
import { BRANCH_LABEL, type BranchStatus } from "@/lib/rules/branch-lifecycle";

export const generateMetadata = pageTitle("Branches");
const TONE: Record<BranchStatus, Tone> = { planned: "neutral", opening: "info", active: "ok", suspended: "warn", closing: "warn", closed: "neutral" };

export default async function BranchesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; sort?: string; hide?: string | string[]; page?: string; at?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "branches", { what: tr("branches") }); if (denied) return denied;
  const { q = "", status = "", sort = "name", hide, page, ok, err, ...sp } = await searchParams, at = placeOf(sp.at), pg = pageOf(page), off = hidden(hide, ["region", "ownership", "tasks", "score"]);
  const order = orderBy(sort, { name: "b.name", region: "coalesce(r.name, br.name)", ownership: "b.ownership", status: "array_position(array['planned','opening','active','suspended','closing','closed'], b.status)", tasks: "open_tasks", score: "last_score" }, "b.name");
  const rows = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string; code: string; status: BranchStatus; ownership: string; region: string | null; brand: string | null; partner: string | null; open_tasks: string; last_score: string | null }>(
    `select b.id, b.name, b.code, b.status, b.ownership, r.name region, br.name brand, p.name partner,
            (select count(*) from tasks t where t.branch_id = b.id and t.status in ('open','in_progress','blocked')) open_tasks,
            (select score from inspections i where i.branch_id = b.id and i.status = 'completed' and not i.set_aside order by completed_at desc limit 1) last_score
       from branches b left join regions r on r.id = b.region_id left join brands br on br.id = b.brand_id left join franchise_partners p on p.id = b.partner_id
      where b.company_id = $1 and ($2 = '' or b.status = $2)
        and ($3 = '' or b.name ilike '%'||$3||'%' or b.code ilike '%'||$3||'%' or coalesce(r.name,'') ilike '%'||$3||'%' or coalesce(br.name,'') ilike '%'||$3||'%' or coalesce(p.name,'') ilike '%'||$3||'%' or exists (select 1 from unnest(b.services) s where s ilike '%'||$3||'%'))${inPlace("b.id", 4)}
      order by ${order}, b.id ${pg.sql}`, [ctx.companyId, status, q, at]));
  const places = await asUser(ctx.user.id, (db) => placeOptions(db, ctx.companyId));
  const more = trim(rows);
  const total = await asUser(ctx.user.id, async (db) => Number((await db.one<{ n: string }>("select count(*) n from branches where company_id = $1", [ctx.companyId]))!.n));
  const keep = new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(at && { at }), ...(sort !== "name" && { sort }), ...(off.length > 0 && { hide: off.join(",") }) });
  const sortHref = (v: string) => { const u = new URLSearchParams(keep); u.set("sort", v); return `/branches?${u}`; }, on = (c: string) => !off.includes(c), head = (k: string, l: string, num = false) => <SortTh k={k} sort={sort} href={sortHref} num={num} first={num ? "-" : ""}>{l}</SortTh>;
  const canAdd = ctx.has("create", "branches");

  return (
    <>
      <PageHeader title={ctx.terms.branch?.plural ?? tr("Branches")} description={tr("{0} location{1} in {2}.", total, total === 1 ? "" : "s", ctx.company.name)}
        actions={<><ButtonLink href="/branches/map">{tr("Map")}</ButtonLink>{canAdd && <><ButtonLink href="/import?kind=branches">{tr("Import")}</ButtonLink><ButtonLink href="/branches/new" variant="primary">{tr("Add branch")}</ButtonLink></>}</>} />
      <Flash ok={ok} err={err} />
      <SavedViews ctx={ctx} page="/branches" query={keep.toString()} />
      <form className="mb-2 flex flex-wrap items-end gap-1.5" role="search" aria-label={tr("Filter branches")}>
        <div className="relative">
          <label htmlFor="q" className="mb-0.5 block text-xs font-medium text-muted">{tr("Search")}</label>
          <Search aria-hidden size={16} className="pointer-events-none absolute bottom-[0.9rem] left-1.5 text-muted" />
          <input id="q" name="q" defaultValue={q} placeholder={tr("Name, code, region, partner")} className="min-h-touch w-[16rem] rounded-md border border-line-strong bg-surface pl-4 pr-1.5 text-sm" />
        </div>
        <div>
          <label htmlFor="status" className="mb-0.5 block text-xs font-medium text-muted">{tr("Status")}</label>
          <select id="status" name="status" defaultValue={status} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm">
            <option value="">{tr("All statuses")}</option>{Object.entries(BRANCH_LABEL).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
          </select>
        </div>
        <PlaceSelect groups={places} at={at} /><input type="hidden" name="sort" value={sort} />{off.length > 0 && <input type="hidden" name="hide" value={off.join(",")} />}
        <Button type="submit">{tr("Apply")}</Button>
        {(q || status || at) && <Link href="/branches" className="min-h-touch content-center text-sm font-medium text-brand">{tr("Clear filters")}</Link>}
      </form>
      {rows.length > 0 && <div className="mb-2"><Columns path="/branches" keep={keep} all={[["region", tr("Region · brand")], ["ownership", tr("Ownership")], ["tasks", tr("Open tasks")], ["score", tr("Last score")]]} off={off} /></div>}
      {rows.length === 0 ? (
        total === 0 ? <StateMessage title={tr("No branches yet")} actions={canAdd ? <ButtonLink href="/branches/new" variant="primary">{tr("Add your first branch")}</ButtonLink> : undefined}>{tr("Branches are the locations you manage: outlets, kitchens, offices or service centres. Add one to start assigning tasks, inspections and purchasing.")}</StateMessage>
          : <StateMessage title={tr("No branches match")} actions={<ButtonLink href="/branches">{tr("Clear filters")}</ButtonLink>}>{tr("Nothing matched{0}{1}. Check the spelling or remove a filter.", q && ` “${q}”`, status && tr(" with status {0}", status))}</StateMessage>
      ) : (
        <TableWrap label={tr("Branches")}>
          <thead><tr>{head("name", tr("Branch"))}{on("region") && head("region", tr("Region · brand"))}{on("ownership") && head("ownership", tr("Ownership"))}{head("status", tr("Status"))}{on("tasks") && head("tasks", tr("Open tasks"), true)}{on("score") && head("score", tr("Last score"), true)}</tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} className="hover:bg-canvas">
                <Td><Link href={`/branches/${b.id}`} className="font-medium text-brand">{b.name}</Link><span className="block text-xs text-muted">{b.code}</span></Td>
                {on("region") && <Td>{[b.region, b.brand].filter(Boolean).join(" · ") || "—"}</Td>}
                {on("ownership") && <Td>{b.ownership === "franchise" ? tr("Franchise") : tr("Company")}{b.partner && <span className="block text-xs text-muted">{b.partner}</span>}</Td>}
                <Td><Status tone={TONE[b.status]}>{tr(BRANCH_LABEL[b.status])}</Status></Td>
                {on("tasks") && <Td num>{b.open_tasks}</Td>}{on("score") && <Td num>{b.last_score === null ? "—" : `${Number(b.last_score)}%`}</Td>}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pages path="/branches" keep={keep} n={pg.n} shown={rows.length} more={more} />
      <p className="mt-1 text-xs text-muted">{tr("Showing {0} of {1}. Search, filter and sort live in the address, so you return here after opening a record.", rows.length, total)}</p>
    </>
  );
}
