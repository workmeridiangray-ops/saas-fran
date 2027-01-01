import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { loadFields } from "@/lib/studio";
import { Designer } from "@/components/studio/Designer";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";
import { RECORD_KINDS, standardLayout, withAllFields, type Block } from "@/lib/rules/layout";
import { KIND_LABEL } from "@/lib/rules/studio";
import { saveRecordLayout, standardAgain } from "../../../pages/actions";

export const generateMetadata = pageTitle("Screen layout");
export default async function LayoutPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { action: "configure", what: tr("the configuration studio") }); if (denied) return denied;
  const { id } = await params, { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => { const t = await db.one<{ id: string; slug: string; plural: string; layout: Block[] | null; v: string }>("select id, slug, plural, layout, md5(coalesce(layout::text, '')) v from record_types where id = $1 and company_id = $2 and not archived", [id, ctx.companyId]); return t && { t, defs: await loadFields(db, ctx.companyId, "records", id) }; });
  if (!d) notFound(); const { t, defs } = d;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">{tr("Configuration studio")}</Link> / <Link href={`/studio/types/${t.id}`} className="text-brand underline">{t.plural}</Link></nav>
      <PageHeader title={tr("{0}: screen layout", t.plural)} description={tr("Arrange the fields people see when they add or open one. The title and branch always come first.")} actions={defs.length > 0 ? <form action={standardAgain}><input type="hidden" name="id" value={t.id} /><SubmitButton variant="secondary">{tr("Back to the standard layout")}</SubmitButton></form> : undefined} /><Flash ok={ok} err={err} />
      {defs.length === 0 ? <p className="text-sm text-muted">{tr("This record type has no fields yet.")} <Link href="/studio" className="text-brand underline">{tr("Add a field")}</Link></p> :
        <Designer initial={t.layout ? withAllFields(t.layout, defs) : standardLayout(defs)} kinds={RECORD_KINDS} stamp={t.v} fields={defs.map((f) => ({ value: f.key, label: f.label + (f.required ? " *" : ""), note: tr(KIND_LABEL[f.kind]) }))} save={saveRecordLayout.bind(null, t.id)} buttons={[{ intent: "save", label: tr("Save layout") }]} />}
    </>
  );
}
