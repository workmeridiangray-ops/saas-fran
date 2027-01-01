import type { Db } from "@/lib/db";
import { tr } from "@/lib/t";

/** One filter for a branch, a region or a brand, written in the address as `at=region:<id>`. */
/** Departments count only where the work has one: `depts` says so. */
export const placeOf = (v: string | undefined, depts = false) => ((depts ? /^(branch|region|brand|dept):[0-9a-f-]{36}$/i : /^(branch|region|brand):[0-9a-f-]{36}$/i).test(v ?? "") ? v! : "");
/** The condition for it. `k` is the number of the parameter holding the place; row-level security already hides other people's branches. */
export const inPlace = (col: string, k: number, dept?: string) => ` and ($${k}::text = '' or ${dept ? `${dept} = case split_part($${k}::text, ':', 1) when 'dept' then nullif(split_part($${k}::text, ':', 2), '')::uuid end or ` : ""}${col} in (select pl.id from branches pl where case split_part($${k}::text, ':', 1) when 'branch' then pl.id when 'region' then pl.region_id else pl.brand_id end = nullif(split_part($${k}::text, ':', 2), '')::uuid))`;
export async function placeOptions(db: Db, company: string, depts = false): Promise<{ label: string; options: { value: string; label: string }[] }[]> {
  const rows = await db.q<{ kind: string; id: string; name: string }>(`select 'brand' kind, id, name from brands where company_id = $1 and id in (select brand_id from branches where company_id = $1)
    union all select 'region', id, name from regions where company_id = $1 and id in (select region_id from branches where company_id = $1) union all select 'branch', id, name from branches where company_id = $1
    ${depts ? "union all select 'dept', id, name from departments where company_id = $1 and status = 'active'" : ""} order by 3`, [company]);
  const of = (k: string, label: string) => ({ label, options: rows.filter((r) => r.kind === k).map((r) => ({ value: `${k}:${r.id}`, label: r.name })) });
  return [of("brand", tr("Brands")), of("region", tr("Regions")), of("branch", tr("Branches")), of("dept", tr("Departments"))].filter((g) => g.options.length > 0);
}
