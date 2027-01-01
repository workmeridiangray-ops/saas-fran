import Link from "next/link";
import { tr, trMessage } from "@/lib/t";
import { asUser } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import { Bars } from "@/components/charts/Bars";
import { CELL, cells, GRID, Plain } from "@/components/studio/Grid";
import { Panel, TableWrap, Td, Th } from "@/components/ui";
import { resourceOf, screenOf } from "@/lib/designer";
import { countRows, runSpec, toSpec, type SavedReport } from "@/lib/reports-custom";
import { titleCase } from "@/lib/format";
import type { Block } from "@/lib/rules/layout";
import type { ColType } from "@/lib/rules/report-builder";

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted">{children}</p>;
const SHOWN = 20;

/** A page the company designed. Everything on it is read as the person looking, so two people can rightly see different figures. */
export async function PageBlocks({ blocks, ctx }: { blocks: Block[]; ctx: Ctx }) {
  const styles = cells(blocks), made: React.ReactNode[] = [];
  for (const b of blocks) made.push(await draw(b, ctx).catch((e) => { console.error("[page block]", (e as Error).message); return <Panel><Note>{tr("This part couldn't be shown.")}</Note></Panel>; }));
  return <div className={`${GRID} items-start`}>{blocks.map((b, i) => <div key={b.id} className={CELL} style={styles[i]}>{made[i]}</div>)}</div>;
}

async function draw(b: Block, ctx: Ctx): Promise<React.ReactNode> {
  // eslint-disable-next-line @next/next/no-img-element
  if (b.kind === "picture") return b.file ? <img src={`/api/files/${b.file}`} alt={b.alt ?? ""} className="w-full rounded-lg object-contain" /> : null;
  if (b.kind === "links") return <Panel title={b.label || undefined}><ul className="flex flex-wrap gap-1">{b.links?.filter((l) => l.href).map((l, i) => <li key={i}>{l.href.startsWith("/") ? <Link href={l.href} className={LINK}>{l.label}</Link> : <a href={l.href} rel="noopener noreferrer" target={l.href.startsWith("https:") ? "_blank" : undefined} className={LINK}>{l.label}{l.href.startsWith("https:") && <span className="sr-only"> {tr("(opens in a new tab)")}</span>}</a>}</li>)}</ul></Panel>;
  if (b.kind === "number" || b.kind === "list") {
    const on = b.dataset ? resourceOf(b.dataset) : null; if (!b.dataset || !on) return null;
    if (!ctx.has("view", on)) return <Panel title={b.label || undefined}><Note>{tr("Your role doesn't include this.")}</Note></Panel>;
    return b.kind === "number" ? number(b, ctx) : list(b, ctx);
  }
  if (b.kind === "report") return b.report ? report(b, ctx) : null;
  return <Plain b={b} />;
}
const LINK = "inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-2 text-sm font-medium text-brand hover:bg-sunken";

async function number(b: Block, ctx: Ctx) {
  const n = await asUser(ctx.user.id, (db) => countRows(db, ctx.companyId, b.dataset!, b.status)), to = screenOf(b.dataset!);
  if (n === null) return <Panel title={b.label || undefined}><Note>{tr("This no longer exists.")}</Note></Panel>;
  const inside = <><span className="block text-sm text-muted">{b.label || tr("Total")}</span><span className="block text-2xl font-semibold tabular-nums">{n.toLocaleString("en")}</span></>;
  return to ? <Link href={to} className="block rounded-lg border border-line bg-surface p-2 shadow-raised hover:bg-sunken">{inside}</Link> : <div className="rounded-lg border border-line bg-surface p-2 shadow-raised">{inside}</div>;
}
async function list(b: Block, ctx: Ctx) {
  const own = b.dataset!.startsWith("record:"), slug = b.dataset!.slice(7), base = own ? `/records/${slug}` : `/${b.dataset}`, n = Math.min(20, b.n ?? 5);
  const rows = await asUser(ctx.user.id, (db) => own
    ? db.q<{ id: string; title: string; status: string }>("select r.id, r.number || ' · ' || r.title title, r.status from records r join record_types t on t.id = r.record_type_id where r.company_id = $1 and t.slug = $2 and ($3::text is null or r.status = $3) order by r.created_at desc limit $4", [ctx.companyId, slug, b.status ?? null, n])
    : db.q<{ id: string; title: string; status: string }>(`select id, title, status from ${b.dataset === "tickets" ? "tickets" : "tasks"} where company_id = $1 and ($2::text is null or status = $2) order by created_at desc limit $3`, [ctx.companyId, b.status ?? null, n]));
  return <Panel title={b.label || undefined}>{rows.length === 0 ? <Note>{tr("Nothing here yet")}</Note> : <ul className="divide-y divide-line">{rows.map((r) => <li key={r.id}><Link href={`${base}/${r.id}`} className="flex min-h-touch items-center justify-between gap-2 text-sm hover:bg-sunken"><span className="min-w-0 truncate font-medium">{r.title}</span><span className="shrink-0 text-muted">{own ? r.status : tr(titleCase(r.status))}</span></Link></li>)}</ul>}</Panel>;
}
async function report(b: Block, ctx: Ctx) {
  const r = await asUser(ctx.user.id, (db) => db.one<SavedReport>("select id, name, dataset, columns, filters, sort, descending, grouping from custom_reports where id = $1 and company_id = $2", [b.report, ctx.companyId]));
  if (!r || !ctx.has("view", resourceOf(r.dataset) ?? "reports")) return <Panel><Note>{tr("You can't open this report, or it was removed.")}</Note></Panel>;
  const d = await runSpec(ctx.user.id, ctx.companyId, toSpec(r), r.grouping ? 200 : SHOWN), money = (n: number) => n.toLocaleString("en", { style: "currency", currency: ctx.company.currency }), num = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
  const show = (v: unknown, t: ColType) => v === null || v === undefined || v === "" ? "—" : v instanceof Date ? v.toISOString().slice(0, 16).replace("T", " ") : t === "money" ? money(Number(v)) : t === "number" ? num(Number(v)) : String(v), right = (t?: ColType) => t === "number" || t === "money";
  if (d.rows.length === 0) return <Panel title={r.name}><Note>{tr("Nothing matches this report yet.")}</Note></Panel>;
  if (r.grouping && b.show !== "table") { const time = d.rows.every((x) => /^\d{4}-\d{2}$/.test(String(x[0]))), all = d.rows.map((x) => ({ label: String(x[0]), value: Number(x[1] ?? 0) }));
    return <Panel><Bars title={r.name} rows={time ? all.slice(-SHOWN) : all.slice(0, SHOWN)} time={time} format={d.types[1] === "money" ? money : num} /></Panel>; }
  return <Panel title={r.name}><TableWrap label={r.name}><thead><tr>{d.headers.map((h, i) => <Th key={h} num={right(d.types[i])}>{trMessage(h)}</Th>)}</tr></thead><tbody>{d.rows.slice(0, SHOWN).map((x, i) => <tr key={i}>{x.map((v, j) => <Td key={j} num={right(d.types[j])}>{show(v, d.types[j]!)}</Td>)}</tr>)}</tbody></TableWrap></Panel>;
}
