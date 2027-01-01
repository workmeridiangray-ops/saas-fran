import { tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import { Panel } from "@/components/ui";
import { Field, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { dateLocale, todayIn } from "@/lib/format";
import { formatMinor } from "@/lib/rules/money";
import { Attachments } from "@/components/records/Attachments";
import { addContact, removeContact, saveHours, saveServices, saveTarget } from "./actions";

const box = "min-h-touch w-full rounded-md border border-line-strong bg-surface px-1 text-sm";
/** Opening hours, contacts and sales targets: what people look up about a branch. */
export async function BranchExtras({ ctx, branch, canEdit }: { ctx: Ctx; branch: { id: string; timezone: string; services: string[] }; canEdit: boolean }) {
  const sales = ctx.has("view", "sales") || ctx.has("view", "royalties");
  const d = await asUser(ctx.user.id, async (db) => ({
    hours: await db.q<{ weekday: number; opens: string | null; closes: string | null }>("select weekday, to_char(opens, 'HH24:MI') opens, to_char(closes, 'HH24:MI') closes from branch_hours where branch_id = $1", [branch.id]),
    contacts: await db.q<{ id: string; name: string; job: string; phone: string; email: string }>("select id, name, job, phone, email from branch_contacts where branch_id = $1 order by name", [branch.id]),
    targets: await db.q<{ month: string; sales_minor: string; actual: string | null }>("select t.month::text, t.sales_minor, (select sum(s.gross_minor - s.exclusions_minor + s.adjustments_minor) from sales_reports s where s.branch_id = t.branch_id and date_trunc('month', s.period)::date = t.month) actual from branch_targets t where t.branch_id = $1 order by t.month desc limit 12", [branch.id]) }));
  const day = (n: number) => new Date(Date.UTC(2024, 0, n)).toLocaleDateString(dateLocale(), { weekday: "long", timeZone: "UTC" }), at = (n: number) => d.hours.find((h) => h.weekday === n), money = (v: string) => formatMinor(Number(v), ctx.company.currency, dateLocale());
  const monthName = (m: string) => new Date(`${m}T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="mt-3 grid items-start gap-3 lg:grid-cols-2 xl:grid-cols-3">
      <Panel title={tr("Opening hours")}>
        {canEdit ? <form action={saveHours} className="space-y-1"><input type="hidden" name="id" value={branch.id} />
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <div key={n} className="grid grid-cols-[6.5rem_1fr_1fr] items-center gap-1 text-sm"><span className="first-letter:uppercase">{day(n)}</span><input type="time" name={`o${n}`} aria-label={tr("{0}, opens", day(n))} defaultValue={at(n)?.opens ?? ""} className={box} /><input type="time" name={`c${n}`} aria-label={tr("{0}, closes", day(n))} defaultValue={at(n)?.closes ?? ""} className={box} /></div>)}
          <p className="text-xs text-muted">{tr("Leave a day empty if the branch is closed. If it closes after midnight, enter the time it closes next morning.")}</p><SubmitButton variant="secondary">{tr("Save hours")}</SubmitButton></form>
          : d.hours.length === 0 ? <p className="text-sm text-muted">{tr("Not set yet.")}</p> : <dl className="space-y-0.5 text-sm">{[1, 2, 3, 4, 5, 6, 7].map((n) => <div key={n} className="flex justify-between gap-1"><dt className="first-letter:uppercase">{day(n)}</dt><dd>{at(n)?.opens ? `${at(n)!.opens} – ${at(n)!.closes}` : tr("Closed")}</dd></div>)}</dl>}
      </Panel>
      <Panel title={tr("Contacts")}>
        {d.contacts.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.contacts.map((c) => <li key={c.id} className="flex items-start justify-between gap-1 py-1 text-sm"><span className="min-w-0 break-words"><span className="font-medium">{c.name}</span>{c.job && <span className="text-muted"> · {c.job}</span>}{c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="block text-brand">{c.phone}</a>}{c.email && <a href={`mailto:${c.email}`} className="block text-brand">{c.email}</a>}</span>
          {canEdit && <form action={removeContact}><input type="hidden" name="id" value={branch.id} /><input type="hidden" name="contact" value={c.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}<span className="sr-only"> {c.name}</span></SubmitButton></form>}</li>)}</ul>}
        {canEdit && <form action={addContact} className="mt-1.5 space-y-1 border-t border-line pt-1.5"><input type="hidden" name="id" value={branch.id} /><div className="grid grid-cols-2 gap-1"><Field label={tr("Contact name")} name="contact_name" required maxLength={120} /><Field label={tr("Job")} name="job" maxLength={120} /><Field label={tr("Contact phone")} name="contact_phone" type="tel" maxLength={40} /><Field label={tr("Contact email")} name="contact_email" type="email" maxLength={200} /></div><SubmitButton variant="secondary">{tr("Add contact")}</SubmitButton></form>}
      </Panel>
      <Panel title={tr("Sales targets")}>
        {d.targets.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.targets.map((t) => <li key={t.month} className="py-1 text-sm"><span className="flex justify-between gap-1"><span className="first-letter:uppercase">{monthName(t.month)}</span><span className="num font-medium">{money(t.sales_minor)}</span></span>{sales && <span className="block text-xs text-muted">{t.actual === null ? tr("No sales reported yet") : tr("{0} reported, {1}% of target", money(t.actual), Math.round((Number(t.actual) / Number(t.sales_minor)) * 100))}</span>}</li>)}</ul>}
        {canEdit && <form action={saveTarget} className="mt-1.5 space-y-1 border-t border-line pt-1.5"><input type="hidden" name="id" value={branch.id} /><div className="grid gap-1 2xl:grid-cols-2"><Field label={tr("Month")} name="month" type="month" required defaultValue={todayIn(branch.timezone).slice(0, 7)} /><Field label={tr("Sales target ({0})", ctx.company.currency)} name="target" inputMode="decimal" required /></div><SubmitButton variant="secondary">{tr("Save target")}</SubmitButton></form>}
      </Panel>
      <Panel title={tr("Services here")}>
        {branch.services.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="flex flex-wrap gap-1">{branch.services.map((s) => <li key={s} className="rounded-md border border-line bg-canvas px-1 py-0.5 text-sm">{s}</li>)}</ul>}
        {canEdit && <form action={saveServices} className="mt-1.5 space-y-1 border-t border-line pt-1.5"><input type="hidden" name="id" value={branch.id} /><TextArea label={tr("What this branch offers")} name="services" rows={3} defaultValue={branch.services.join("\n")} hint={tr("One on each line, such as Delivery or Parking. You can search branches by these.")} /><SubmitButton variant="secondary">{tr("Save services")}</SubmitButton></form>}
      </Panel>
      <Attachments ctx={ctx} table="branches" id={branch.id} back={`/branches/${branch.id}`} title={tr("Branch documents")} canUpload={canEdit} />
    </div>
  );
}
