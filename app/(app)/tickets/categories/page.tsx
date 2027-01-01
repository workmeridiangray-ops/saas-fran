import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addCategory, retireCategory } from "../actions";
import { departmentOptions, memberOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, TableWrap, Td, Th } from "@/components/ui";

export const generateMetadata = pageTitle("Ticket categories");

export default async function TicketCategories({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { action: "configure", module: "tickets", what: tr("ticket categories") }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({ departments: await departmentOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId),
    rows: await db.q<{ id: string; name: string; department: string | null; assignee_id: string | null; open: number }>("select c.id, c.name, d.name department, c.assignee_id, (select count(*)::int from tickets t where t.company_id = c.company_id and lower(t.category) = lower(c.name) and t.status in ('open','in_progress')) open from ticket_categories c left join departments d on d.id = c.department_id where c.company_id = $1 and c.active order by c.name", [ctx.companyId]) }));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/tickets" className="text-brand underline">{tr("Tickets")}</Link> / {tr("Categories")}</nav>
      <PageHeader title={tr("Ticket categories")} description={tr("People choose a category when they raise a ticket, and it goes straight to the right department or person.")} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_22rem]">
        {d.rows.length === 0 ? <StateMessage title={tr("No categories yet")}>{tr("Until you add one, people write their own words and someone has to pass each ticket on.")}</StateMessage> : (
          <TableWrap label={tr("Ticket categories")}><thead><tr><Th>{tr("Category")}</Th><Th>{tr("Goes to")}</Th><Th num>{tr("Open tickets")}</Th><Th><span className="sr-only">{tr("Remove")}</span></Th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.id}><Td className="font-medium">{r.name}</Td><Td>{[r.department, r.assignee_id && (d.people.find((p) => p.user_id === r.assignee_id)?.name ?? tr("Someone who has left"))].filter(Boolean).join(" · ") || tr("Nobody in particular")}</Td><Td num>{r.open}</Td>
              <Td><form action={retireCategory}><input type="hidden" name="id" value={r.id} /><SubmitButton variant="secondary" pending="…" aria-label={tr("Remove {0}", r.name)}>{tr("Remove")}</SubmitButton></form></Td></tr>)}</tbody></TableWrap>)}
        <FormCard title={tr("Add a category")}><form action={addCategory} className="space-y-2"><Field label={tr("Name")} name="name" required maxLength={60} placeholder={tr("Broken equipment")} />
          {d.departments.length > 0 && <Select label={tr("Department")} name="department_id" placeholder={tr("None")} options={d.departments.map((x) => ({ value: x.id, label: x.name }))} />}
          <Select label={tr("Person")} name="assignee_id" placeholder={tr("Nobody in particular")} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} hint={tr("Used only for branches this person covers.")} />
          <SubmitButton pending={tr("Saving…")}>{tr("Add category")}</SubmitButton></form></FormCard>
      </div>
    </>
  );
}
