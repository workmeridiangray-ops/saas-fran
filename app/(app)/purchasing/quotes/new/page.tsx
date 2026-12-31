import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions } from "@/lib/data/pickers";
import { createQuoteRequest } from "../../actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("Ask for quotes");
export default async function NewQuote({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "purchasing", { action: "create", module: "purchasing", what: tr("asking for quotes") }); if (denied) return denied;
  const { err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId),
    suppliers: await db.q<{ id: string; name: string; portal: boolean }>("select s.id, s.name, exists (select 1 from memberships m where m.supplier_id = s.id and m.status = 'active') portal from suppliers s where s.company_id = $1 and s.status = 'approved' order by s.name", [ctx.companyId]),
    contractors: await db.q<{ id: string; name: string }>("select m.user_id id, coalesce(nullif(p.display_name,''), p.email) name from memberships m join profiles p on p.id = m.user_id where m.company_id = $1 and m.external_kind = 'contractor' and m.status = 'active' order by 2", [ctx.companyId]) }));
  const box = (name: string, x: { id: string; name: string }, note?: string) => <label key={x.id} className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name={name} value={x.id} className="h-2 w-2" />{x.name}{note && <span className="text-xs text-muted">{note}</span>}</label>;
  return (
    <><PageHeader title={tr("Ask for quotes")} description={tr("Each person you ask answers in their own portal and never sees the others.")} /><Flash err={err} />
      <FormCard><form action={createQuoteRequest} className="space-y-2"><Field label={tr("What do you need?")} name="title" required maxLength={200} /><TextArea label={tr("Details")} name="details" rows={5} />
        <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("For branch")} name="branch_id" placeholder={tr("Whole company")} options={d.branches.map((b) => ({ value: b.id, label: b.name }))} /><Field label={tr("Needed by")} name="needed_by" type="date" /></div>
        <fieldset><legend className="text-sm font-medium">{tr("Suppliers")}</legend>{d.suppliers.length === 0 ? <p className="text-sm text-muted">{tr("Add suppliers first.")}</p> : d.suppliers.map((s) => box("supplier", s, s.portal ? undefined : tr("no portal user yet; invite one from People & access")))}</fieldset>
        {d.contractors.length > 0 && <fieldset><legend className="text-sm font-medium">{tr("Contractors")}</legend>{d.contractors.map((c) => box("contractor", c))}</fieldset>}
        <div className="flex gap-1"><SubmitButton pending={tr("Sending…")}>{tr("Send request")}</SubmitButton><Link href="/purchasing?tab=quotes" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></FormCard></>
  );
}
