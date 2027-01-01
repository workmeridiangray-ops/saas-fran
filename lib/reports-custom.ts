import { asUser, type Db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { buildQuery, DATASETS, recordDataset, type ColType, type DatasetDef, type Grouping, type ReportSpec } from "@/lib/rules/report-builder";
import { loadDatasetFields, loadFields } from "@/lib/studio";
import type { FieldDef } from "@/lib/rules/studio";

export interface SavedReport { id: string; name: string; dataset: string; columns: string[]; filters: ReportSpec["filters"]; sort: string | null; descending: boolean; grouping: Grouping | null }

export const toSpec = (r: SavedReport): ReportSpec => ({ dataset: r.dataset, columns: r.columns, filters: r.filters ?? {}, sort: r.sort ?? undefined, desc: r.descending, group: r.grouping ?? undefined });

/** What a dataset looks like for this company: a built-in one, or one of its own record types. Null when it doesn't exist. */
export async function resolveDataset(db: Db, companyId: string, dataset: string): Promise<{ def: DatasetDef; custom: FieldDef[] } | null> {
  if (Object.hasOwn(DATASETS, dataset)) return { def: DATASETS[dataset]!, custom: await loadDatasetFields(db, companyId, dataset) };
  if (!dataset.startsWith("record:")) return null;
  const t = await db.one<{ id: string; plural: string; statuses: string[] }>("select id, plural, statuses from record_types where company_id = $1 and slug = $2", [companyId, dataset.slice(7)]);
  return t && { def: recordDataset(t), custom: await loadFields(db, companyId, "records", t.id) };
}
/** Run a spec as a person: row-level security decides which rows they get. */
export async function runSpec(userId: string, companyId: string, spec: ReportSpec, limit?: number): Promise<{ headers: string[]; types: ColType[]; rows: unknown[][] }> {
  return asUser(userId, async (db: Db) => {
    const d = await resolveDataset(db, companyId, spec.dataset); if (!d) throw new Error("This report no longer exists.");
    const q = buildQuery(spec, d.custom, limit, d.def);
    return { headers: q.headers, types: q.types, rows: await db.qa(q.sql, [companyId, ...q.params]) };
  });
}
export async function runSpecCsv(userId: string, companyId: string, spec: ReportSpec) {
  const r = await runSpec(userId, companyId, spec); return { csv: toCsv(r.headers, r.rows), rows: r.rows.length };
}
/** How many rows a dataset has for this person, optionally with one status. */
export async function countRows(db: Db, companyId: string, dataset: string, status?: string): Promise<number | null> {
  const d = await resolveDataset(db, companyId, dataset); if (!d) return null;
  const q = buildQuery({ dataset, columns: [d.def.cols[0]!.id], filters: { status } }, [], undefined, d.def);
  return (await db.one<{ n: number }>(`select count(*)::int n from (${q.sql}) x`, [companyId, ...q.params]))!.n;
}
