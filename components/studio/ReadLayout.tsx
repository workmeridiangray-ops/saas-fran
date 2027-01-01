import { CELL, cells, GRID, Plain } from "@/components/studio/Grid";
import { withAllFields, type Block } from "@/lib/rules/layout";
import { isVisible, showValue, type CustomValues, type FieldDef } from "@/lib/rules/studio";

/** A record's details in the company's own layout, for someone who can look but not change. Fields that don't apply are left out. */
export function ReadLayout({ layout, defs, values }: { layout: Block[]; defs: FieldDef[]; values: CustomValues }) {
  const blocks = withAllFields(layout, defs).filter((b) => b.kind !== "field" || isVisible(defs.find((d) => d.key === b.field)!, (k) => String(values[k] ?? ""))), styles = cells(blocks);
  return <div className={`${GRID} items-start`}>{blocks.map((b, i) => { const f = defs.find((d) => d.key === b.field);
    return <div key={b.id} className={CELL} style={styles[i]}>{f && b.kind === "field" ? <dl><dt className="text-xs text-muted">{f.label}</dt><dd className="text-sm">{showValue(f, values[f.key])}</dd></dl> : <Plain b={b} />}</div>; })}</div>;
}
