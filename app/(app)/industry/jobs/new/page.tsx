import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { gate, myBranches, people } from "../../data";
import { createJob } from "../../actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("New job");
interface Parent { id: string; number: string; customer: string; contact: string; address: string; title: string; spec: Record<string, string>; branch_id: string; steps: { text: string }[] }
export default async function NewJob({ searchParams }: { searchParams: Promise<{ kind?: string; parent?: string; err?: string }> }) {
  await loadLocale();
  const { ctx, denied } = await gate("jobs", "create"); if (denied) return denied; const { err, ...sp } = await searchParams, print = sp.kind !== "service", pid = /^[0-9a-f-]{36}$/i.test(sp.parent ?? "") ? sp.parent! : null;
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await myBranches(db, ctx.companyId), people: await people(db, ctx.companyId), p: pid ? await db.one<Parent>("select id, number, customer, contact, address, title, spec, branch_id, steps from jobs where id = $1 and company_id = $2", [pid, ctx.companyId]) : null })), p = d.p;
  return (
    <><PageHeader title={p ? (print ? tr("Reprint {0}", p.number) : tr("Warranty visit for {0}", p.number)) : print ? tr("New print job") : tr("New service job")} /><Flash err={err} />
      <FormCard><form action={createJob} className="space-y-2"><input type="hidden" name="kind" value={print ? "print" : "service"} />{p && <><input type="hidden" name="parent_id" value={p.id} /><Field label={tr("Why it needs redoing")} name="reason" required /></>}
        <Select label={tr("Branch")} name="branch_id" options={d.branches} defaultValue={p?.branch_id} /><Field label={print ? tr("What to print") : tr("Work to do")} name="title" required maxLength={200} defaultValue={p?.title} />
        <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Customer")} name="customer" required maxLength={120} defaultValue={p?.customer} /><Field label={tr("Phone or email")} name="contact" maxLength={200} defaultValue={p?.contact} /></div>
        {print ? <div className="grid gap-2 sm:grid-cols-2">{[["quantity", tr("Quantity")], ["size", tr("Size")], ["material", tr("Paper or material")], ["colour", tr("Colour")], ["finishing", tr("Finishing")]].map(([k, l]) => <Field key={k} label={l!} name={k!} maxLength={120} defaultValue={p?.spec[k!]} />)}</div>
          : <><Field label={tr("Address")} name="address" maxLength={400} defaultValue={p?.address} /><Select label={tr("Technician")} name="assignee_id" placeholder={tr("Assign later")} options={d.people} /><TextArea label={tr("Checklist")} name="steps" rows={4} hint={tr("One step per line.")} defaultValue={p?.steps.map((s) => s.text).join("\n")} /><Field label={tr("Warranty (months)")} name="warranty" type="number" min={0} max={120} /></>}
        <div className="grid gap-2 sm:grid-cols-2"><Field label={print ? tr("Due") : tr("Appointment")} name="due_at" type="datetime-local" /><Field label={tr("Price ({0})", ctx.company.currency)} name="price" inputMode="decimal" /></div>
        <div className="flex gap-1"><SubmitButton pending={tr("Creating…")}>{tr("Create job")}</SubmitButton><Link href={`/industry/jobs?kind=${print ? "print" : "service"}`} className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></FormCard></>
  );
}
