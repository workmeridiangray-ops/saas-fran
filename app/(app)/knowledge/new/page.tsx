import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { asUser } from "@/lib/db";
import { createDocument } from "../actions";
import { Audience } from "../Audience";
import { audienceOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("New document");

export default async function NewDoc({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "documents", { action: "create", module: "documents", what: tr("writing documents") }); if (denied) return denied;
  const { err } = await searchParams; const who = await asUser(ctx.user.id, (db) => audienceOptions(db, ctx.companyId));
  return (
    <>
      <PageHeader title={tr("New document")} description={tr("It starts as a draft. Nothing reaches staff until you publish it.")} /><Flash err={err} />
      <FormCard className="max-w-prose"><form action={createDocument} className="space-y-2">
        <Field label={tr("Title")} name="title" required /><Select label={tr("Type")} name="kind" options={[{ value: "sop", label: tr("Standard operating procedure") }, { value: "policy", label: tr("Policy") }, { value: "template", label: tr("Template") }]} />
        <TextArea label={tr("Content")} name="body" rows={12} hint={tr("Plain text. Blank lines separate paragraphs.")} /><Field label={tr("Review by (optional)")} name="expires_on" type="date" hint={tr("You'll see it flagged when it's due for review.")} />
        <details><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Who it's for, and when it starts")}</summary><div className="mt-1 space-y-2"><Audience {...who} /></div></details>
        <div className="flex gap-1"><SubmitButton pending={tr("Saving…")}>{tr("Save draft")}</SubmitButton><Link href="/knowledge" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></FormCard>
    </>
  );
}
