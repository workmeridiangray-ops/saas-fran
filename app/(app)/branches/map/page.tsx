import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { BRANCH_LABEL, type BranchStatus } from "@/lib/rules/branch-lifecycle";
import { dateLocale } from "@/lib/format";
import { drawMap, H, labelOf, W } from "@/lib/map";

export const generateMetadata = pageTitle("Branch map");
export default async function BranchMap({ searchParams }: { searchParams: Promise<{ z?: string; c?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "branches", { what: tr("branches") }); if (denied) return denied;
  const sp = await searchParams, z = Math.max(-12, Math.min(20, Math.round(Number(sp.z) || 0))), m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?)$/.exec(sp.c ?? ""), c = m && Math.abs(Number(m[1])) <= 180 && Math.abs(Number(m[2])) <= 84 ? ([Number(m[1]), Number(m[2])] as [number, number]) : undefined;
  const all = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string; code: string; status: BranchStatus; latitude: string | null; longitude: string | null; region: string | null }>("select b.id, b.name, b.code, b.status, b.latitude, b.longitude, r.name region from branches b left join regions r on r.id = b.region_id where b.company_id = $1 and b.status <> 'closed' order by b.name limit 2000", [ctx.companyId]));
  const placed = all.filter((b) => b.latitude !== null), missing = all.filter((b) => b.latitude === null), d = placed.length ? drawMap(placed.map((b) => ({ id: b.id, name: b.name, lat: Number(b.latitude), lng: Number(b.longitude), open: b.status === "active" })), { z, c }) : null;
  const to = (nz: number, nc = d!.centre) => `/branches/map?z=${nz}&c=${nc[0]},${nc[1]}`, tool = "inline-flex min-h-touch min-w-touch items-center justify-center rounded-md border border-line-strong bg-surface px-2 text-sm font-medium hover:bg-sunken", editable = ctx.has("edit", "branches");
  const km = d && (d.scale.km >= 1 ? `${d.scale.km.toLocaleString(dateLocale())} km` : `${d.scale.km * 1000} m`);
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/branches" className="text-brand underline">{tr("Branches")}</Link> / {tr("Map")}</nav>
      <PageHeader title={tr("Branch map")} description={tr("{0} of {1} branches have a position.", placed.length, all.length)} />
      {!d ? <StateMessage title={tr("No branch has a position yet")} actions={<ButtonLink href="/branches">{tr("Choose a branch")}</ButtonLink>}>{tr("Open a branch and enter its latitude and longitude, or press “Use where I am now” while you're there. You can also import them.")}</StateMessage> : <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line bg-info-bg shadow-raised">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface p-1.5">
            <ul className="flex flex-wrap gap-3 text-sm"><li className="flex items-center gap-1"><svg aria-hidden width="16" height="16"><circle cx="8" cy="8" r="6" className="fill-brand" /></svg>{tr("Open¦branch")}</li><li className="flex items-center gap-1"><svg aria-hidden width="16" height="16"><circle cx="8" cy="8" r="5" strokeWidth="3" className="fill-surface stroke-brand" /></svg>{tr("Not open yet, or paused")}</li></ul>
            <div className="flex gap-1">{d.canZoomIn && <Link href={to(z + 1)} scroll={false} aria-label={tr("Zoom in")} className={tool}>+</Link>}{d.canZoomOut && <Link href={to(z - 1)} scroll={false} aria-label={tr("Zoom out")} className={tool}>−</Link>}<Link href="/branches/map" scroll={false} className={tool}>{tr("Show all")}</Link></div></div>
          <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={tr("Map of branches. The list below has the same branches.")} className="block h-auto w-full">
            <path d={d.land} className="fill-canvas stroke-line-strong" strokeWidth="0.75" /><path d={d.borders} fill="none" className="stroke-line-strong" strokeWidth="0.75" />
            {d.pins.map((p) => { const one = p.places.length === 1, names = p.places.map((x) => x.name).join(", "), open = p.places.every((x) => x.open); return (
              <a key={p.places[0]!.id} href={one ? `/branches/${p.places[0]!.id}` : to(z + 2, [Number((p.places.reduce((s, x) => s + x.lng, 0) / p.places.length).toFixed(4)), Number((p.places.reduce((s, x) => s + x.lat, 0) / p.places.length).toFixed(4))])} aria-label={one ? names : tr("{0} branches close together: {1}", p.places.length, names)} className="group outline-none">
                <title>{names}</title><circle cx={p.x} cy={p.y} r="22" fill="transparent" /><circle cx={p.x} cy={p.y} r={one ? 8 : 13} strokeWidth={one && !open ? 4 : 2} className={`${one && !open ? "fill-surface stroke-brand" : "fill-brand stroke-surface"} group-hover:stroke-ink group-focus-visible:stroke-ink`} />
                {!one && <text x={p.x} y={p.y + 5} textAnchor="middle" className="fill-surface text-sm font-semibold">{p.places.length}</text>}
                {one && p.label && <text x={p.label === "right" ? p.x + 14 : p.x - 14} y={p.y + 5} textAnchor={p.label === "right" ? "start" : "end"} paintOrder="stroke" strokeWidth="4" strokeLinejoin="round" className="fill-ink stroke-canvas text-sm font-medium">{labelOf(p)}</text>}</a>); })}
            <g transform={`translate(16 ${H - 20})`}><path d={`M0 -6V0H${d.scale.px.toFixed(1)}V-6`} fill="none" strokeWidth="2" className="stroke-ink" /><text x="4" y="-8" className="fill-ink text-xs">{km}</text></g>
          </svg></div>
        <p className="text-xs text-muted">{tr("Country outlines only, without streets. Each branch's page has a link to a street map of its address.")}</p>
        <TableWrap label={tr("Branches on the map")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Region")}</Th><Th>{tr("Status")}</Th><Th>{tr("Position")}</Th></tr></thead><tbody>{placed.map((b) => <tr key={b.id}><Td><Link href={`/branches/${b.id}`} className="font-medium text-brand">{b.name}</Link><span className="block text-xs text-muted">{b.code}</span></Td><Td>{b.region ?? "—"}</Td><Td><Status tone={b.status === "active" ? "ok" : "neutral"}>{tr(BRANCH_LABEL[b.status])}</Status></Td><Td><Link href={to(z + 4, [Number(b.longitude), Math.max(-84, Math.min(84, Number(b.latitude)))])} className="text-brand underline">{Number(b.latitude)}, {Number(b.longitude)}</Link></Td></tr>)}</tbody></TableWrap></div>}
      {missing.length > 0 && <div className="mt-3"><Panel title={tr("Without a position")}><ul className="flex flex-wrap gap-2 text-sm">{missing.slice(0, 100).map((b) => <li key={b.id}><Link href={`/branches/${b.id}`} className="inline-flex min-h-touch items-center text-brand underline">{b.name}</Link></li>)}</ul>{editable && <p className="text-xs text-muted">{tr("Open one to set where it is.")}</p>}</Panel></div>}
    </>);
}
