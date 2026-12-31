import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { saveField } from "../../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";
import { KIND_LABEL, type Kind } from "@/lib/rules/studio";

export const metadata = { title: "Edit field" };
export default async function EditField({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { action: "configure", what: "the configuration studio" }); if (denied) return denied;
  const { id } = await params; const { err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const f = await db.one<{ id: string; label: string; kind: Kind; section: string; required: boolean; key: string; show_if_key: string | null; show_if_value: string | null; entity: string; record_type_id: string | null }>("select * from custom_fields where id = $1 and company_id = $2 and not archived", [id, ctx.companyId]);
    return f && { f, by: await db.q<{ key: string; label: string; kind: Kind; options: string[] }>("select key, label, kind, options from custom_fields where company_id = $1 and entity = $2 and record_type_id is not distinct from $3 and id <> $4 and not archived and kind in ('select','checkbox') and show_if_key is null order by position", [ctx.companyId, f.entity, f.record_type_id, id]) };
  });
  if (!d) notFound(); const { f } = d;
  const conditions = d.by.flatMap((x) => (x.kind === "checkbox" ? [["true", "yes"], ["false", "no"]] : x.options.map((o) => [o, o])).map(([v, l]) => ({ value: JSON.stringify([x.key, v]), label: `${x.label} is ${l}` })));
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">Configuration studio</Link> / {f.label}</nav>
      <PageHeader title={`Edit ${f.label}`} description={KIND_LABEL[f.kind]} /><Flash err={err} />
      <FormCard><form action={saveField} className="space-y-2"><input type="hidden" name="id" value={f.id} />
        <Field label="Field name" name="label" defaultValue={f.label} required maxLength={60} />
        <Field label="Section" name="section" defaultValue={f.section} maxLength={60} hint="Fields with the same section are shown together under this heading." />
        <Select label="Show this field" name="show_if" placeholder="Always" options={conditions} defaultValue={f.show_if_key ? JSON.stringify([f.show_if_key, f.show_if_value]) : ""} hint={conditions.length ? "While it's hidden it isn't required, and nothing is saved for it." : "Add a list or yes/no field in the same place to make this one depend on it."} />
        {f.kind !== "checkbox" && <label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="required" defaultChecked={f.required} className="h-2 w-2" />Required</label>}
        <div className="flex gap-1"><SubmitButton>Save field</SubmitButton><Link href="/studio" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">Cancel</Link></div></form></FormCard>
    </>
  );
}
