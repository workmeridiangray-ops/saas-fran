"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { validateSpec, type Grouping, type ReportSpec } from "@/lib/rules/report-builder";
import { resolveDataset } from "@/lib/reports-custom";

function specFromForm(f: FormData): ReportSpec {
  const opt = (k: string) => str(f, k) || undefined, by = opt("by"), measure = str(f, "measure") as Grouping["measure"];
  return { dataset: str(f, "dataset"), columns: f.getAll("col").map(String), filters: { status: opt("status"), from: opt("from"), to: opt("to") }, sort: opt("sort"), desc: str(f, "dir") === "desc", group: by ? { by, measure: measure || "count", of: opt("of") } : undefined };
}

export async function saveCustomReport(f: FormData) {
  const ctx = await requireCtx(); const spec = specFromForm(f); const name = str(f, "name"), g = spec.group;
  const back = `/reports/builder?${new URLSearchParams([["dataset", spec.dataset], ["go", "1"], ...spec.columns.map((c) => ["col", c]), ...Object.entries({ status: spec.filters.status, from: spec.filters.from, to: spec.filters.to, sort: spec.sort, dir: spec.desc ? "desc" : "asc", by: g?.by, measure: g?.measure, of: g?.of }).filter((x): x is [string, string] => !!x[1])])}`;
  return run(back, "/reports", "Report saved.", async () => {
    if (!ctx.has("create", "reports")) fail("You don't have permission to save reports.");
    if (name.length < 2) fail("Give the report a name.");
    await asUser(ctx.user.id, async (db) => {
      const d = await resolveDataset(db, ctx.companyId, spec.dataset); if (!d) return fail("Choose what the report is about.");
      if (!ctx.has("export", d.def.resource)) fail("You don't have permission to export that data.");
      const err = validateSpec(spec, d.custom, d.def); if (err) fail(err);
      await db.q("insert into custom_reports(company_id, name, dataset, columns, filters, sort, descending, created_by, grouping) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [ctx.companyId, name, spec.dataset, g ? [g.by] : spec.columns, JSON.stringify(Object.fromEntries(Object.entries(spec.filters).filter(([, v]) => v))), g ? null : spec.sort ?? null, !!spec.desc, ctx.user.id, g ? JSON.stringify(g) : null]);
    });
  });
}
export async function deleteCustomReport(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/reports", "/reports", "Report removed.", async () => {
    const n = await asUser(ctx.user.id, (db) => db.q("delete from custom_reports where id = $1 returning id", [id]));
    if (n.length === 0) fail("You can't remove that report.");
  });
}
