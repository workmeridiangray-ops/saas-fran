import { titleCase } from "@/lib/format";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { createTask } from "../actions";
import { branchOptions, memberOptions, departmentOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";
import { loadFields } from "@/lib/studio";
import { CustomFields } from "@/components/studio/CustomFields";

export const generateMetadata = pageTitle("New task");

export default async function NewTask({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { action: "create", module: "tasks", what: tr("creating tasks") }); if (denied) return denied;
  const { err } = await searchParams;
  const o = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId), departments: await departmentOptions(db, ctx.companyId), defs: await loadFields(db, ctx.companyId, "tasks") }));
  return (
    <>
      <PageHeader title={tr("New task")} description={tr("For work that comes round again, set up a repeating task instead.")} actions={<Link href="/tasks/repeating" className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Repeating tasks")}</Link>} />
      <Flash err={err} />
      <FormCard>
        <form action={createTask} className="space-y-2">
          <Field label={tr("Title")} name="title" required />
          <TextArea label={tr("Details")} name="description" />
          <div className="grid gap-2 sm:grid-cols-2">
            <Select label={tr("Branch")} name="branch_id" placeholder={tr("Company-wide")} options={o.branches.map((b) => ({ value: b.id, label: b.name }))} />
            <Select label={tr("Assign to")} name="assignee_id" placeholder={tr("Unassigned")} options={o.people.map((p) => ({ value: p.user_id, label: p.name }))} />
            {o.departments.length > 0 && <Select label={tr("Department")} name="department_id" placeholder={tr("None")} options={o.departments.map((x) => ({ value: x.id, label: x.name }))} />}
            <Field label={tr("Due")} name="due" type="datetime-local" hint={tr("In the branch's time zone.")} />
            <Select label={tr("Priority")} name="priority" defaultValue="normal" options={["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: tr(titleCase(v)) }))} />
          </div>
          <label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="requires_evidence" /> {tr("Require proof of completion")}</label>
          <CustomFields defs={o.defs} />
          <div className="flex gap-1"><SubmitButton pending={tr("Creating…")}>{tr("Create task")}</SubmitButton><Link href="/tasks" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div>
        </form>
      </FormCard>
    </>
  );
}
