import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { planSession } from "../../actions";
import { branchOptions, memberOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("Plan a session");

export default async function NewSession({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { action: "assign", module: "training", what: tr("planning sessions") }); if (denied) return denied;
  const { err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId), courses: await db.q<{ id: string; title: string }>("select id, title from courses where company_id = $1 and status = 'active' order by title", [ctx.companyId]) }));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training/sessions" className="text-brand underline">{tr("Training sessions")}</Link> / {tr("New")}</nav>
      <PageHeader title={tr("Plan a session")} /><Flash err={err} />
      <FormCard className="max-w-prose"><form action={planSession} className="space-y-2">
        <Field label={tr("Title")} name="title" required /><Select label={tr("Branch")} name="branch_id" placeholder={tr("Company-wide")} options={d.branches.map((b) => ({ value: b.id, label: b.name }))} />
        <div className="grid grid-cols-2 gap-2"><Field label={tr("Starts")} name="starts" type="datetime-local" required hint={tr("In the branch's time zone.")} /><Field label={tr("Minutes")} name="minutes" type="number" min={5} max={1440} defaultValue="60" /></div>
        <div className="grid grid-cols-2 gap-2"><Field label={tr("Place")} name="place" /><Field label={tr("Trainer")} name="trainer" /></div>
        <Select label={tr("Course it covers")} name="course_id" placeholder={tr("None")} options={d.courses.map((c) => ({ value: c.id, label: c.title }))} /><label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="completes" />{tr("Attending completes the course, without the quiz")}</label>
        <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Who should come")}</legend><div className="max-h-[18rem] overflow-y-auto rounded-md border border-line px-1">{d.people.map((p) => <label key={p.user_id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="user_ids" value={p.user_id} />{p.name}</label>)}</div></fieldset>
        <SubmitButton pending={tr("Saving…")}>{tr("Plan session")}</SubmitButton></form></FormCard>
    </>
  );
}
