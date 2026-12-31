/**
 * Custom reports. People pick a dataset, columns and simple filters, or a total per group; the SQL is assembled only from the
 * whitelists below, never from user text, and always runs as the person (row-level security applies). Columns marked with
 * another table's name bring in related information: the join is written here, so nobody can widen it.
 */
import type { FieldDef } from "./studio";
import type { Resource } from "./permissions";

export type Dataset = keyof typeof SETS | `record:${string}`;
export type ColType = "text" | "date" | "number" | "money";
export interface Col { id: string; label: string; sql: string; type?: ColType }
export interface DatasetDef { label: string; resource: Resource; from: string; alias: string; statuses: string[]; created: string; cols: Col[] }

const branch: Col[] = [{ id: "branch", label: "Branch", sql: "b.name" }, { id: "region", label: "Branch region", sql: "r.name" }, { id: "brand", label: "Branch brand", sql: "br.name" }, { id: "ownership", label: "Branch ownership", sql: "b.ownership" }];
const BR = "left join regions r on r.id = b.region_id left join brands br on br.id = b.brand_id";
const SETS = {
  branches: {
    label: "Branches", resource: "branches", alias: "b", created: "b.created_at", statuses: ["planned", "opening", "active", "suspended", "closing", "closed"],
    from: "branches b left join regions r on r.id = b.region_id left join brands br on br.id = b.brand_id",
    cols: [
      { id: "code", label: "Code", sql: "b.code" }, { id: "name", label: "Name", sql: "b.name" }, { id: "status", label: "Status", sql: "b.status" },
      { id: "ownership", label: "Ownership", sql: "b.ownership" }, { id: "region", label: "Region", sql: "r.name" }, { id: "brand", label: "Brand", sql: "br.name" },
      { id: "timezone", label: "Time zone", sql: "b.timezone" }, { id: "created", label: "Added", sql: "b.created_at", type: "date" },
    ],
  },
  tasks: {
    label: "Tasks", resource: "tasks", alias: "t", created: "t.created_at", statuses: ["open", "in_progress", "blocked", "done", "cancelled"],
    from: `tasks t left join branches b on b.id = t.branch_id ${BR} left join profiles p on p.id = t.assignee_id`,
    cols: [
      { id: "title", label: "Title", sql: "t.title" }, ...branch, { id: "assignee", label: "Assignee", sql: "coalesce(p.display_name, p.email)" },
      { id: "status", label: "Status", sql: "t.status" }, { id: "priority", label: "Priority", sql: "t.priority" }, { id: "due", label: "Due", sql: "t.due_at", type: "date" },
      { id: "completed", label: "Completed", sql: "t.completed_at", type: "date" }, { id: "created", label: "Created", sql: "t.created_at", type: "date" },
    ],
  },
  tickets: {
    label: "Tickets", resource: "tickets", alias: "t", created: "t.created_at", statuses: ["open", "in_progress", "resolved", "closed"],
    from: `tickets t left join branches b on b.id = t.branch_id ${BR} left join profiles p on p.id = t.assignee_id`,
    cols: [
      { id: "number", label: "Number", sql: "t.number" }, { id: "title", label: "Title", sql: "t.title" }, { id: "kind", label: "Type", sql: "t.kind" }, { id: "category", label: "Category", sql: "t.category" }, { id: "assignee", label: "Assignee", sql: "coalesce(p.display_name, p.email)" }, ...branch,
      { id: "status", label: "Status", sql: "t.status" }, { id: "priority", label: "Priority", sql: "t.priority" }, { id: "raised", label: "Raised", sql: "t.created_at", type: "date" },
      { id: "due", label: "Respond by", sql: "t.due_at", type: "date" }, { id: "resolved", label: "Resolved", sql: "t.resolved_at", type: "date" },
    ],
  },
  inspections: {
    label: "Inspections", resource: "inspections", alias: "i", created: "i.created_at", statuses: ["scheduled", "completed", "cancelled"],
    from: `inspections i join branches b on b.id = i.branch_id and b.company_id = i.company_id ${BR} join inspection_templates t on t.id = i.template_id and t.company_id = i.company_id left join profiles p on p.id = i.inspector_id`,
    cols: [
      ...branch, { id: "template", label: "Template", sql: "t.name" }, { id: "inspector", label: "Inspector", sql: "coalesce(p.display_name, p.email)" },
      { id: "status", label: "Status", sql: "i.status" }, { id: "scheduled", label: "Scheduled for", sql: "i.scheduled_for", type: "date" }, { id: "completed", label: "Completed", sql: "i.completed_at", type: "date" },
      { id: "score", label: "Score", sql: "i.score", type: "number" }, { id: "critical", label: "Critical failure", sql: "i.critical_failed" },
    ],
  },
  findings: {
    label: "Findings", resource: "inspections", alias: "f", created: "f.created_at", statuses: ["open", "fixed_pending_verification", "verified", "reopened"],
    from: `findings f join branches b on b.id = f.branch_id and b.company_id = f.company_id ${BR} join inspections i on i.id = f.inspection_id join inspection_templates t on t.id = i.template_id left join lateral (select a.due_at, coalesce(p.display_name, p.email) who from corrective_actions a left join profiles p on p.id = a.assignee_id where a.finding_id = f.id order by a.created_at desc limit 1) a on true`,
    cols: [
      { id: "finding", label: "Finding", sql: "f.text" }, { id: "severity", label: "Severity", sql: "f.severity" }, { id: "status", label: "Status", sql: "f.status" }, ...branch, { id: "template", label: "Inspection template", sql: "t.name" },
      { id: "comment", label: "What was found", sql: "f.comment" }, { id: "fixer", label: "Being fixed by", sql: "a.who" }, { id: "fix_due", label: "Fix due", sql: "a.due_at", type: "date" }, { id: "raised", label: "Raised", sql: "f.created_at", type: "date" },
    ],
  },
  requisitions: {
    label: "Purchase requests", resource: "purchasing", alias: "q", created: "q.created_at", statuses: ["draft", "submitted", "approved", "rejected", "ordered", "closed", "cancelled"],
    from: `requisitions q join branches b on b.id = q.branch_id and b.company_id = q.company_id ${BR} join suppliers s on s.id = q.supplier_id and s.company_id = q.company_id left join profiles p on p.id = q.requester_id`,
    cols: [
      { id: "number", label: "Number", sql: "q.number" }, ...branch, { id: "supplier", label: "Supplier", sql: "s.name" }, { id: "requester", label: "Requested by", sql: "coalesce(p.display_name, p.email)" },
      { id: "status", label: "Status", sql: "q.status" }, { id: "total", label: "Total", sql: "q.total_minor", type: "money" }, { id: "created", label: "Created", sql: "q.created_at", type: "date" },
    ],
  },
  orders: {
    label: "Purchase orders", resource: "purchasing", alias: "o", created: "o.created_at", statuses: ["sent", "partially_received", "received", "cancelled"],
    from: `purchase_orders o join branches b on b.id = o.branch_id and b.company_id = o.company_id ${BR} join suppliers s on s.id = o.supplier_id and s.company_id = o.company_id join requisitions q on q.id = o.requisition_id and q.company_id = o.company_id`,
    cols: [
      { id: "number", label: "Number", sql: "o.number" }, { id: "request", label: "Purchase request", sql: "q.number" }, ...branch, { id: "supplier", label: "Supplier", sql: "s.name" }, { id: "status", label: "Status", sql: "o.status" },
      { id: "total", label: "Total", sql: "o.total_minor", type: "money" }, { id: "acknowledged", label: "Acknowledged", sql: "o.acknowledged_at", type: "date" }, { id: "created", label: "Placed", sql: "o.created_at", type: "date" },
    ],
  },
  training: {
    label: "Training", resource: "training", alias: "e", created: "e.completed_at", statuses: ["assigned", "passed", "failed"],
    from: "enrolments e join courses c on c.id = e.course_id and c.company_id = e.company_id join profiles p on p.id = e.user_id",
    cols: [
      { id: "person", label: "Person", sql: "coalesce(p.display_name, p.email)" }, { id: "course", label: "Course", sql: "c.title" }, { id: "status", label: "Status", sql: "e.status" }, { id: "score", label: "Score", sql: "e.score", type: "number" },
      { id: "attempts", label: "Attempts", sql: "e.attempts", type: "number" }, { id: "completed", label: "Completed", sql: "e.completed_at", type: "date" }, { id: "expires", label: "Expires", sql: "e.expires_at", type: "date" },
    ],
  },
  statements: {
    label: "Royalty statements", resource: "royalties", alias: "s", created: "s.created_at", statuses: ["draft", "in_review", "approved", "issued", "void"],
    from: `statements s join branches b on b.id = s.branch_id and b.company_id = s.company_id ${BR} join franchise_partners fp on fp.id = s.partner_id and fp.company_id = s.company_id`,
    cols: [
      { id: "number", label: "Number", sql: "s.number" }, { id: "partner", label: "Partner", sql: "fp.name" }, ...branch, { id: "period", label: "Period", sql: "to_char(s.period, 'YYYY-MM')" }, { id: "status", label: "Status", sql: "s.status" },
      { id: "base", label: "Royalty base", sql: "s.base_minor", type: "money" }, { id: "royalty", label: "Royalty", sql: "s.royalty_minor", type: "money" }, { id: "due", label: "Due", sql: "s.due_date", type: "date" },
    ],
  },
  sales: {
    label: "Sales", resource: "sales", alias: "x", created: "x.created_at", statuses: [],
    from: `sales_reports x join branches b on b.id = x.branch_id and b.company_id = x.company_id ${BR}`,
    cols: [
      ...branch, { id: "period", label: "Period", sql: "to_char(x.period, 'YYYY-MM')" }, { id: "gross", label: "Gross sales", sql: "x.gross_minor", type: "money" }, { id: "exclusions", label: "Exclusions", sql: "x.exclusions_minor", type: "money" },
      { id: "adjustments", label: "Adjustments", sql: "x.adjustments_minor", type: "money" }, { id: "submitted", label: "Submitted", sql: "x.created_at", type: "date" },
    ],
  },
  shifts: {
    label: "Shifts", resource: "people", alias: "h", created: "h.starts_at", statuses: [],
    from: `shifts h join branches b on b.id = h.branch_id and b.company_id = h.company_id ${BR} join profiles p on p.id = h.user_id`,
    cols: [
      { id: "person", label: "Person", sql: "coalesce(p.display_name, p.email)" }, ...branch, { id: "starts", label: "Starts", sql: "h.starts_at", type: "date" }, { id: "ends", label: "Ends", sql: "h.ends_at", type: "date" },
      { id: "hours", label: "Hours", sql: "round(extract(epoch from h.ends_at - h.starts_at) / 3600, 2)", type: "number" },
    ],
  },
} satisfies Record<string, DatasetDef>;
export const DATASETS: Record<string, DatasetDef> = SETS;
export const isDataset = (d: string): d is Dataset => d in SETS || /^record:[a-z][a-z0-9-]{1,30}$/.test(d);

/** One of the company's own record types as something to report on. `typeId` comes from the database, never from a form. */
export function recordDataset(t: { id: string; plural: string; statuses: string[] }): DatasetDef {
  if (!/^[0-9a-f-]{36}$/i.test(t.id)) throw new Error("bad record type");
  return { label: t.plural, resource: "records", alias: "t", created: "t.created_at", statuses: t.statuses, from: `(select * from records where record_type_id = '${t.id}') t left join branches b on b.id = t.branch_id ${BR} left join profiles p on p.id = t.created_by`,
    cols: [{ id: "number", label: "Number", sql: "t.number" }, { id: "title", label: "Title", sql: "t.title" }, { id: "status", label: "Status", sql: "t.status" }, ...branch, { id: "creator", label: "Added by", sql: "coalesce(p.display_name, p.email)" }, { id: "created", label: "Added", sql: "t.created_at", type: "date" }, { id: "updated", label: "Last changed", sql: "t.updated_at", type: "date" }] };
}

export interface Filters { status?: string; from?: string; to?: string }
/** A total per group: count the rows, or add up / average one numeric column. Dates are grouped by month. */
export interface Grouping { by: string; measure: "count" | "sum" | "avg"; of?: string }
export interface ReportSpec { dataset: string; columns: string[]; filters: Filters; sort?: string; desc?: boolean; group?: Grouping }
export const MAX_COLUMNS = 14;

/** The selectable columns for a dataset, including the company's own fields (ids look like "cf:seats"). */
export function columnCatalog(dataset: string, custom: FieldDef[] = [], def: DatasetDef | undefined = DATASETS[dataset]): Col[] {
  if (!def) return [];
  const expr = (f: FieldDef) => { const v = `${def.alias}.custom ->> '${f.key.replace(/[^a-z0-9_]/g, "")}'`; return f.kind === "number" ? `(${v})::numeric` : f.kind === "link" ? `(select l.number || ' ' || l.title from records l where l.id::text = ${v})` : v; };
  return [...def.cols, ...custom.map((f): Col => ({ id: `cf:${f.key}`, label: f.label, sql: expr(f), type: f.kind === "number" ? "number" : "text" }))];
}
const numeric = (c?: Col) => c?.type === "number" || c?.type === "money";

export function validateSpec(spec: ReportSpec, custom: FieldDef[] = [], def: DatasetDef | undefined = DATASETS[spec.dataset]): string | null {
  if (!isDataset(spec.dataset) || !def) return "Choose what the report is about.";
  const cat = columnCatalog(spec.dataset, custom, def), ids = cat.map((c) => c.id), g = spec.group;
  if (g) {
    const by = cat.find((c) => c.id === g.by); if (!by || numeric(by)) return "Choose what to group by.";
    if (!["count", "sum", "avg"].includes(g.measure)) return "Choose what to measure.";
    if (g.measure !== "count" && !numeric(cat.find((c) => c.id === g.of))) return "Choose a number to add up or average.";
  } else {
    if (spec.columns.length === 0) return "Pick at least one column.";
    if (spec.columns.length > MAX_COLUMNS) return `Pick ${MAX_COLUMNS} columns at most.`;
    if (new Set(spec.columns).size !== spec.columns.length) return "A column is listed twice.";
    if (spec.columns.some((c) => !ids.includes(c))) return "One of the columns isn't available.";
    if (spec.sort && !spec.columns.includes(spec.sort)) return "Sort by one of the chosen columns.";
  }
  const { status, from, to } = spec.filters;
  if (status && !def.statuses.includes(status)) return "That status isn't valid for this report.";
  for (const d of [from, to]) if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)))) return "Dates must look like 2026-03-31.";
  if (from && to && from > to) return "The start date is after the end date.";
  return null;
}

export interface Query { sql: string; params: unknown[]; headers: string[]; types: ColType[] }
/** Build the parameterised query. $1 is the company id; filters add $2.. as needed. Money comes out in whole currency units. */
export function buildQuery(spec: ReportSpec, custom: FieldDef[] = [], limit?: number, def: DatasetDef | undefined = DATASETS[spec.dataset]): Query {
  const err = validateSpec(spec, custom, def); if (err || !def) throw new Error(err ?? "unknown dataset");
  const byId = new Map(columnCatalog(spec.dataset, custom, def).map((c) => [c.id, c])), out = (c: Col) => (c.type === "money" ? `round(${c.sql} / 100.0, 2)` : c.sql);
  const where = [`${def.alias}.company_id = $1`], params: unknown[] = [];
  const p = (v: unknown) => { params.push(v); return `$${params.length + 1}`; };
  if (spec.filters.status) where.push(`${def.alias}.status = ${p(spec.filters.status)}`);
  if (spec.filters.from) where.push(`${def.created} >= ${p(spec.filters.from)}::date`);
  if (spec.filters.to) where.push(`${def.created} < ${p(spec.filters.to)}::date + 1`);
  const tail = `from ${def.from} where ${where.join(" and ")}`, max = limit ? ` limit ${Math.floor(limit)}` : "";
  if (spec.group) {
    const g = spec.group, by = byId.get(g.by)!, of = g.of ? byId.get(g.of) : undefined, time = by.type === "date" || by.id === "period";
    const key = by.type === "date" ? `to_char(${by.sql}, 'YYYY-MM')` : by.sql, val = g.measure === "count" ? "count(*)::int" : `round(${g.measure}(${of!.sql})${of!.type === "money" ? " / 100.0" : ""}, 2)`;
    return { sql: `select coalesce((${key})::text, '(none)'), ${val} ${tail} group by 1 order by ${time ? "1" : "2 desc nulls last, 1"}${max}`, params, types: ["text", g.measure === "count" ? "number" : of!.type!],
      headers: [by.type === "date" ? `${by.label} (month)` : by.label, g.measure === "count" ? "Count" : `${g.measure === "sum" ? "Total" : "Average"} ${of!.label.toLowerCase()}`] };
  }
  const cols = spec.columns.map((id) => byId.get(id)!), sortCol = spec.sort ? byId.get(spec.sort) : undefined;
  const order = sortCol ? `${sortCol.sql} ${spec.desc ? "desc" : "asc"} nulls last` : `${def.created} desc nulls last`;
  return { sql: `select ${cols.map(out).join(", ")} ${tail} order by ${order}${max}`, params, headers: cols.map((c) => c.label), types: cols.map((c) => c.type ?? "text") };
}
