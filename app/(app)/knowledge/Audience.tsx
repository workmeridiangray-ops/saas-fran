import { tr } from "@/lib/t";
import { Field, Select } from "@/components/ui/fields";

const box = "flex min-h-touch items-center gap-1 text-sm";
/** Who a document is for. Nothing ticked means everyone. */
export function Audience({ branches, roles, courses, value }: { branches: { id: string; name: string }[]; roles: { id: string; name: string }[]; courses: { id: string; title: string }[]; value?: { branch_ids: string[]; role_ids: string[]; effective_on: string | null; course_id: string | null } }) {
  const list = (legend: string, name: string, rows: { id: string; name: string }[], on: string[] = []) => rows.length > 0 && <fieldset><legend className="text-sm font-medium">{legend}</legend><div className="max-h-[12rem] overflow-y-auto">{rows.map((r) => <label key={r.id} className={box}><input type="checkbox" name={name} value={r.id} defaultChecked={on.includes(r.id)} />{r.name}</label>)}</div></fieldset>;
  return (<>
    <p className="text-sm text-muted">{tr("Leave everything unticked to reach the whole company. People it isn't for don't see it.")}</p>
    <div className="grid gap-2 sm:grid-cols-2">{list(tr("Branches"), "branch_ids", branches, value?.branch_ids)}{list(tr("Roles"), "role_ids", roles.map((r) => ({ ...r, name: tr(r.name) })), value?.role_ids)}</div>
    <Field label={tr("Takes effect on")} name="effective_on" type="date" defaultValue={value?.effective_on ?? ""} />
    {courses.length > 0 && <Select label={tr("Course that goes with it")} name="course_id" placeholder={tr("None")} defaultValue={value?.course_id ?? ""} options={courses.map((c) => ({ value: c.id, label: c.title }))} hint={tr("When you publish a new version you can ask everyone to take it again.")} />}
  </>);
}
