import { getLocale, loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { FormLines } from "@/components/forms/FormLines";
import { Starters } from "@/components/forms/Starters";
import { Field } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";
import { writeItems, type TemplateItem } from "@/lib/rules/inspection";
import { startersFor } from "@/lib/starters";
import { publishForm, retireForm } from "../../actions";

export const generateMetadata = pageTitle("Inspection template");

export default async function InspectionForm({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "inspections", { module: "inspections", what: tr("inspections") }); if (denied) return denied;
  const { id } = await params, { from = "", ok, err } = await searchParams, fresh = id === "new"; if (!fresh && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => ({
    may: (await db.one<{ may: boolean }>("select app.has_perm($1, 'inspections', 'edit') and app.has_perm($1, 'inspections', 'create') may", [ctx.companyId]))!.may,
    t: fresh ? null : await db.one<{ id: string; name: string; items: TemplateItem[]; status: string }>("select id, name, items, status from inspection_templates where id = $1 and company_id = $2", [id, ctx.companyId]) }));
  if (!fresh && !d.t) notFound(); if (fresh && !d.may) return guard({ ...ctx, has: () => false }, "inspections", { what: tr("writing inspection templates") });
  const t = d.t, ready = fresh ? await startersFor("inspection", ctx.company.industry, await getLocale()) : [], start = ready.find((s) => s.id === from), edit = d.may && t?.status !== "archived";
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/inspections?tab=templates" className="text-brand underline">{tr("Templates")}</Link> / {t?.name ?? tr("New template")}</nav>
      <PageHeader title={t?.name ?? tr("New template")} description={edit ? tr("Changing it publishes a new version. Inspections already planned or done keep the questions they had.") : undefined} actions={t?.status === "archived" ? <Status tone="neutral">{tr("Replaced or retired")}</Status> : undefined} /><Flash ok={ok} err={err} />
      {fresh && <Starters rows={ready} path="/inspections/forms/new" chosen={from} />}
      <Panel>{edit ? <form key={from} action={publishForm} className="space-y-3">{t && <input type="hidden" name="id" value={t.id} />}
        <div className="max-w-form"><Field label={tr("Name")} name="name" required maxLength={120} defaultValue={t?.name ?? start?.name} /></div>
        <FormLines kind="inspection" initial={t ? writeItems(t.items) : start?.items ?? ""} placeholder={tr("Premises clean | 2\nFire extinguisher in date | 3 | critical")} />
        <SubmitButton pending={tr("Publishing…")}>{t ? tr("Publish new version") : tr("Save template")}</SubmitButton></form> : <FormLines kind="inspection" initial={writeItems(t!.items)} readOnly />}</Panel>
      {edit && t && <form action={retireForm} className="mt-3"><input type="hidden" name="id" value={t.id} /><SubmitButton variant="danger" pending="…">{tr("Retire this template")}</SubmitButton><p className="mt-0.5 text-xs text-muted">{tr("It can't be chosen any more. Past inspections stay.")}</p></form>}
    </>
  );
}
