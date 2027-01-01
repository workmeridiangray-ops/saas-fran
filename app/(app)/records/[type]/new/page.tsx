import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { loadType } from "../../data";
import { createRecord } from "../../actions";
import { branchOptions } from "@/lib/data/pickers";
import { loadFields } from "@/lib/studio";
import { CustomFields } from "@/components/studio/CustomFields";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export default async function NewRecord({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "records", { action: "create", what: tr("adding records") }); if (denied) return denied;
  const { type } = await params; const { err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => { const t = await loadType(db, ctx.companyId, type); if (!t) return null; return { t, defs: await loadFields(db, ctx.companyId, "records", t.id), branches: await branchOptions(db, ctx.companyId) }; });
  if (!d || d.t.archived) notFound();
  return (
    <>
      <PageHeader title={tr("Add {0}", d.t.singular.toLowerCase())} description={tr("It starts as {0}.", d.t.statuses[0])} />
      <Flash err={err} />
      <FormCard className={d.t.layout ? "!max-w-none" : ""}>
        <form action={createRecord} className="space-y-2">
          <input type="hidden" name="type" value={d.t.slug} />
          <Field label={tr("Title")} name="title" required maxLength={200} />
          <Select label={tr("Branch")} name="branch_id" options={d.branches.map((b) => ({ value: b.id, label: b.name }))} placeholder={tr("Not tied to a branch")} />
          <CustomFields defs={d.defs} layout={d.t.layout} />
          <div className="flex gap-1"><SubmitButton pending={tr("Saving…")}>{tr("Save")}</SubmitButton><Link href={`/records/${d.t.slug}`} className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div>
        </form>
      </FormCard>
    </>
  );
}
