import type { Db } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import type { Resource } from "@/lib/rules/permissions";

export const GROUPS = { branch: "Branches", region: "Regions", brand: "Brands", partner: "Franchise partners" } as const;
export type By = keyof typeof GROUPS;
export interface CompareRow { id: string | null; name: string | null; branches: number; sales: number | null; before: number | null; purchases: number | null; score: number | null; findings: number | null; overdue: number | null; late: number | null; complaints: number | null; happy: number | null; owed: number | null; owed_late: number | null }
export type Measure = Exclude<keyof CompareRow, "id" | "name">;
interface Def { key: Measure; label: string; kind: "count" | "money" | "percent" | "stars"; resource?: Resource; module?: string; only?: By; meaning: string }
/** What each column is, and what someone needs to see it. A column they can't see is left out: a zero would be a wrong answer. */
export const MEASURES: Def[] = [
  { key: "branches", label: "Branches", kind: "count", meaning: "Branches that aren't closed, now" },
  { key: "sales", label: "Net sales", kind: "money", resource: "sales", module: "royalties", meaning: "Monthly sales reports in the period, after exclusions and adjustments" },
  { key: "before", label: "Before", kind: "money", resource: "sales", module: "royalties", meaning: "The same for the period it is compared with" },
  { key: "purchases", label: "Ordered", kind: "money", resource: "purchasing", module: "purchasing", meaning: "Purchase orders placed in the period, except cancelled ones" },
  { key: "score", label: "Inspection score", kind: "percent", resource: "inspections", module: "inspections", meaning: "Average of inspections completed in the period" },
  { key: "findings", label: "Open findings", kind: "count", resource: "inspections", module: "inspections", meaning: "Not yet verified, now" },
  { key: "overdue", label: "Overdue tasks", kind: "count", resource: "tasks", module: "tasks", meaning: "Past their deadline, now" },
  { key: "late", label: "Late tickets", kind: "count", resource: "tickets", module: "tickets", meaning: "Open past their deadline, now" },
  { key: "complaints", label: "Complaints", kind: "count", resource: "tickets", module: "tickets", meaning: "Customer complaints raised in the period" },
  { key: "happy", label: "Customer score", kind: "stars", resource: "marketing", module: "marketing", meaning: "Average survey answer in the period, out of 5" },
  { key: "owed", label: "Royalties owed", kind: "money", resource: "royalties", module: "royalties", only: "partner", meaning: "Issued statements not yet paid, now" },
  { key: "owed_late", label: "Of which late", kind: "money", resource: "royalties", module: "royalties", only: "partner", meaning: "Past their due date, now" },
];
export const measuresFor = (ctx: Ctx, by: By) => MEASURES.filter((m) => (!m.resource || ctx.has("view", m.resource)) && (!m.module || ctx.modules.includes(m.module)) && (!m.only || m.only === by) && !(m.key === "branches" && by === "branch"));

const GROUP_SQL: Record<By | "all", [id: string, name: string, join: string, where: string]> = {
  branch: ["b.id", "b.name", "", ""], region: ["b.region_id", "g.name", "left join regions g on g.id = b.region_id", ""], brand: ["b.brand_id", "g.name", "left join brands g on g.id = b.brand_id", ""],
  partner: ["b.partner_id", "g.name", "join franchise_partners g on g.id = b.partner_id", ""], all: ["null::uuid", "null", "", ""],
};
/** One row for each group, added up from the branches the reader may see. Every average is over the records themselves, never an average of averages. */
export async function compare(db: Db, ctx: Ctx, by: By | "all", p: { from: string; to: string; beforeFrom: string; beforeTo: string }): Promise<CompareRow[]> {
  const [id, name, join] = GROUP_SQL[by], tz = ctx.company.timezone;
  const rows = await db.q<Record<keyof CompareRow, string | null>>(
    `with b as (select b.id, b.status, ${id} gid, ${name} gname from branches b ${join} where b.company_id = $1),
      s as (select b.gid, sum(r.gross_minor - r.exclusions_minor + r.adjustments_minor) filter (where r.period >= $2 and r.period < $3) now, sum(r.gross_minor - r.exclusions_minor + r.adjustments_minor) filter (where r.period >= $4 and r.period < $5) before from sales_reports r join b on b.id = r.branch_id where r.company_id = $1 group by 1),
      o as (select b.gid, sum(x.total_minor) n from purchase_orders x join b on b.id = x.branch_id where x.company_id = $1 and x.status <> 'cancelled' and x.created_at >= $2::date::timestamp at time zone $6 and x.created_at < $3::date::timestamp at time zone $6 group by 1),
      i as (select b.gid, avg(x.score) n from inspections x join b on b.id = x.branch_id where x.company_id = $1 and x.status = 'completed' and not x.set_aside and x.completed_at >= $2::date::timestamp at time zone $6 and x.completed_at < $3::date::timestamp at time zone $6 group by 1),
      f as (select b.gid, count(*) n from findings x join b on b.id = x.branch_id where x.company_id = $1 and x.status <> 'verified' group by 1),
      t as (select b.gid, count(*) n from tasks x join b on b.id = x.branch_id where x.company_id = $1 and x.status in ('open','in_progress','blocked') and x.due_at < now() group by 1),
      k as (select b.gid, count(*) filter (where x.status in ('open','in_progress') and x.due_at < now()) late, count(*) filter (where x.kind = 'customer_complaint' and x.created_at >= $2::date::timestamp at time zone $6 and x.created_at < $3::date::timestamp at time zone $6) complaints from tickets x join b on b.id = x.branch_id where x.company_id = $1 group by 1),
      h as (select b.gid, avg(x.score) n from survey_responses x join b on b.id = x.branch_id where x.company_id = $1 and x.created_at >= $2::date::timestamp at time zone $6 and x.created_at < $3::date::timestamp at time zone $6 group by 1),
      w as (select b.gid, sum(app.statement_outstanding(x.id)) n, sum(app.statement_outstanding(x.id)) filter (where x.due_date < app.today($1)) late from statements x join b on b.id = x.branch_id where x.company_id = $1 and x.status = 'issued' group by 1),
      g as (select gid, gname, count(*) filter (where status <> 'closed') n from b group by 1, 2)
     select g.gid id, g.gname name, g.n branches, s.now sales, s.before, coalesce(o.n, 0) purchases, i.n score, coalesce(f.n, 0) findings, coalesce(t.n, 0) overdue, coalesce(k.late, 0) late, coalesce(k.complaints, 0) complaints, h.n happy, coalesce(w.n, 0) owed, coalesce(w.late, 0) owed_late
       from g left join s on s.gid is not distinct from g.gid left join o on o.gid is not distinct from g.gid left join i on i.gid is not distinct from g.gid left join f on f.gid is not distinct from g.gid left join t on t.gid is not distinct from g.gid
         left join k on k.gid is not distinct from g.gid left join h on h.gid is not distinct from g.gid left join w on w.gid is not distinct from g.gid where g.n > 0 or s.now is not null order by g.gname nulls last`, [ctx.companyId, p.from, p.to, p.beforeFrom, p.beforeTo, tz]);
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "id" || k === "name" ? v : v === null ? null : Number(v)])) as unknown as CompareRow);
}
/** Change against the earlier period, in percent; null when there is nothing to compare with. */
export const change = (r: CompareRow) => (r.sales === null || !r.before || r.before < 0 ? null : ((r.sales - r.before) / r.before) * 100);
export function sortRows(rows: CompareRow[], key: string, down: boolean): CompareRow[] {
  const v = (r: CompareRow) => (key === "change" ? change(r) : key === "name" ? null : (r[key as Measure] ?? null));
  if (key === "name") return [...rows].sort((a, b) => (a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name)) * (down ? -1 : 1));
  return [...rows].sort((a, b) => { const x = v(a), y = v(b); return x === null ? (y === null ? 0 : 1) : y === null ? -1 : down ? y - x : x - y; });   // no figure always comes last
}
