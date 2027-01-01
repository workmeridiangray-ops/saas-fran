import { tr } from "@/lib/t";

export function PlaceSelect({ groups, at }: { groups: { label: string; options: { value: string; label: string }[] }[]; at: string }) {
  return <div><label htmlFor="at" className="mb-0.5 block text-xs font-medium text-muted">{tr("Where")}</label>
    <select id="at" name="at" defaultValue={at} className="min-h-touch max-w-[16rem] rounded-md border border-line-strong bg-surface px-1.5 text-sm"><option value="">{tr("Everywhere")}</option>{groups.map((g) => <optgroup key={g.label} label={g.label}>{g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)}</select></div>;
}
