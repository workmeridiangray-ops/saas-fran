import { titleCase } from "@/lib/format";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { createTicket } from "../actions";
import { branchOptions, memberOptions, departmentOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";
import { loadFields } from "@/lib/studio";
import { CustomFields } from "@/components/studio/CustomFields";

export const generateMetadata = pageTitle("Raise a ticket");

export default async function NewTicket({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { action: "create", module: "tickets", what: tr("raising tickets") }); if (denied) return denied;
  const { err } = await searchParams;
  const o = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId), departments: await departmentOptions(db, ctx.companyId), cats: await db.q<{ name: string }>("select name from ticket_categories where company_id = $1 and active order by name", [ctx.companyId]), defs: await loadFields(db, ctx.companyId, "tickets") }));
  return (
    <>
      <PageHeader title={tr("Raise a ticket")} /><Flash err={err} />
      <FormCard><form action={createTicket} className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Type")} name="kind" options={[{ value: "internal", label: tr("Internal request") }, { value: "customer_complaint", label: tr("Customer complaint") }, { value: "incident", label: tr("Incident / safety") }]} />
          <Select label={tr("Priority")} name="priority" defaultValue="normal" options={["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: tr(titleCase(v)) }))} /></div>
        <Field label={tr("Title")} name="title" required /><TextArea label={tr("What happened?")} name="body" rows={4} />
        <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Branch")} name="branch_id" placeholder={tr("Company-wide")} options={o.branches.map((b) => ({ value: b.id, label: b.name }))} /><Select label={tr("Assign to")} name="assignee_id" placeholder={tr("Unassigned")} options={o.people.map((p) => ({ value: p.user_id, label: p.name }))} /></div>
        <div className="grid gap-2 sm:grid-cols-2">{o.cats.length > 0 ? <Select label={tr("Category")} name="category" placeholder={tr("Something else")} options={o.cats.map((c) => ({ value: c.name, label: c.name }))} hint={tr("It decides who gets the ticket, unless you choose someone.")} /> : <Field label={tr("Category")} name="category" placeholder={tr("Equipment, purchasing, refund…")} />}
          {o.departments.length > 0 && <Select label={tr("Department")} name="department_id" placeholder={tr("None")} options={o.departments.map((x) => ({ value: x.id, label: x.name }))} />}</div>
        <CustomFields defs={o.defs} />
        <div className="flex gap-1"><SubmitButton pending={tr("Raising…")}>{tr("Raise ticket")}</SubmitButton><Link href="/tickets" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div>
      </form></FormCard>
    </>
  );
}
