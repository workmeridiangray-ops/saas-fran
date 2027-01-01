"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n/LocaleProvider";
import { Field, Select } from "@/components/ui/fields";
import { withAllFields, type Block } from "@/lib/rules/layout";
import { CELL, cells, GRID, Plain } from "@/components/studio/Grid";
import { bySection, inputName, isVisible, type CustomValues, type FieldDef } from "@/lib/rules/studio";

/**
 * Renders the company's own fields for a record form. Values come back as cf_<key> inputs. A field that depends on another is
 * hidden and switched off while it doesn't apply, so it is neither required nor sent. The server and the database check the same rule.
 */
export function CustomFields({ defs, values = {}, layout }: { defs: FieldDef[]; values?: CustomValues; layout?: Block[] | null }) {
  const t = useT(), box = useRef<HTMLDivElement>(null), start = Object.fromEntries(defs.map((d) => [d.key, String(values[d.key] ?? "")]));
  const [now, setNow] = useState<Record<string, string>>(start);
  useEffect(() => {
    const form = box.current?.closest("form"); if (!form || !defs.some((d) => d.show_if_key)) return;
    const read = () => setNow(Object.fromEntries(defs.map((d) => { const e = form.elements.namedItem(inputName(d.key)); return [d.key, e instanceof HTMLInputElement && e.type === "checkbox" ? String(e.checked) : ((e as HTMLInputElement | null)?.value ?? "")]; })));
    const later = () => setTimeout(read, 0); read();                     // a reset changes the values only after the event
    for (const e of ["input", "change", "nm:restored"]) form.addEventListener(e, read); form.addEventListener("reset", later);
    return () => { for (const e of ["input", "change", "nm:restored"]) form.removeEventListener(e, read); form.removeEventListener("reset", later); };
  }, [defs]);
  if (defs.length === 0) return null;
  const one = (d: FieldDef) => {
    const name = inputName(d.key), v = values[d.key], off = !isVisible(d, (k) => now[k] ?? "");
    const input = d.kind === "select" || d.kind === "link" ? <Select label={`${d.label}${d.required ? " *" : ""}`} name={name} disabled={off} options={d.kind === "link" ? d.linkOptions ?? [] : d.options.map((o) => ({ value: o, label: o }))} placeholder={t("Choose…")} defaultValue={typeof v === "string" ? v : ""} />
      : d.kind === "checkbox" ? <label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name={name} disabled={off} defaultChecked={v === true} className="h-2 w-2" />{d.label}</label>
        : <Field label={d.label} name={name} disabled={off} required={d.required} type={d.kind === "number" ? "number" : d.kind === "date" ? "date" : "text"} step={d.kind === "number" ? "any" : undefined} defaultValue={v === undefined ? "" : String(v)} />;
    return <div key={d.key} hidden={off}>{input}</div>;
  };
  if (layout) {                                                        // designed by the company; fields added since are at the end
    const blocks = withAllFields(layout, defs), styles = cells(blocks);
    return <div ref={box} className={`${GRID} items-start`}>{blocks.map((b, i) => <div key={b.id} className={CELL} style={styles[i]}>{b.kind === "field" ? one(defs.find((d) => d.key === b.field)!) : <Plain b={b} />}</div>)}</div>;
  }
  return (
    <div ref={box} className="space-y-2">{bySection(defs).map((g) => (
      <fieldset key={g.section} hidden={g.defs.every((d) => !isVisible(d, (k) => now[k] ?? ""))} className="space-y-2 rounded-md border border-line p-2">
        <legend className="px-0.5 text-sm font-medium">{g.section || t("Additional details")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">{g.defs.map(one)}</div>
      </fieldset>))}</div>
  );
}
