import { tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import { branchOptions } from "@/lib/data/pickers";
import { Alert, Panel, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { formatMinor } from "@/lib/rules/money";
import { dateLocale, fmtDate, todayIn } from "@/lib/format";
import { approveDay, reportMonth, returnDay, submitDay } from "./actions";

interface Day { id: string; branch_id: string; branch: string; day: string; gross: string; refunds: string; cash: string; card: string; other: string; paid_out: string; difference: string; note: string; status: "submitted" | "checked" | "sent_back"; check_note: string; who: string | null; mine: boolean }
interface Month { branch_id: string; branch: string; month: string; days: number; gross: string; refunds: string; back: number; reported: string | null; ended: boolean }
const TONE: Record<Day["status"], Tone> = { submitted: "info", checked: "ok", sent_back: "warn" };
const WORD: Record<Day["status"], string> = { submitted: "To check", checked: "Checked", sent_back: "Sent back" };

/** What each till took, what was really there, and the difference; then the month added up from its days. */
export async function DailySales({ ctx, branch = "", day = "" }: { ctx: Ctx; branch?: string; day?: string }) {
  const only = /^[0-9a-f-]{36}$/i.test(branch) ? branch : null, on = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null, today = todayIn(ctx.company.timezone), m = (n: number | string) => formatMinor(Number(n), ctx.company.currency);
  const d = await asUser(ctx.user.id, async (db) => ({
    branches: await branchOptions(db, ctx.companyId),
    days: await db.q<Day>(`select s.id, s.branch_id, b.name branch, s.day::text, s.gross_minor gross, s.refunds_minor refunds, s.cash_minor cash, s.card_minor card, s.other_minor other, s.paid_out_minor paid_out, s.difference_minor difference, s.note, s.status, s.check_note, p.name who, s.submitted_by = $2 mine
        from daily_sales s join branches b on b.id = s.branch_id left join public.company_people($1) p on p.user_id = s.submitted_by where s.company_id = $1 and ($3::uuid is null or s.branch_id = $3) and ($4::date is null or s.day = $4) order by (s.status = 'sent_back') desc, s.day desc, b.name limit 120`, [ctx.companyId, ctx.user.id, only, on]),
    missing: (await db.q<{ name: string }>("select b.name from branches b where b.company_id = $1 and b.status = 'active' and exists (select 1 from daily_sales s where s.branch_id = b.id and s.day > app.today($1) - 30) and not exists (select 1 from daily_sales s where s.branch_id = b.id and s.day = app.today($1) - 1) order by b.name", [ctx.companyId])).map((x) => x.name),
    months: await db.q<Month>(`select x.branch_id, x.branch, x.m::text as month, x.days, x.gross, x.refunds, x.back, (r.gross_minor - r.exclusions_minor + r.adjustments_minor)::text reported, x.m + interval '1 month' <= app.today($1) ended
        from (select s.branch_id, b.name branch, date_trunc('month', s.day)::date m, count(*)::int days, sum(s.gross_minor)::text gross, sum(s.refunds_minor)::text refunds, count(*) filter (where s.status = 'sent_back')::int back
                from daily_sales s join branches b on b.id = s.branch_id where s.company_id = $1 and s.day >= date_trunc('month', app.today($1)) - interval '3 months' and ($2::uuid is null or s.branch_id = $2) group by 1, 2, 3) x
        left join sales_reports r on r.branch_id = x.branch_id and r.period = x.m order by x.m desc, x.branch`, [ctx.companyId, only]) }));
  const may = ctx.has("create", "sales"), check = ctx.has("edit", "sales") || ctx.has("create", "royalties");
  const month = (v: string) => new Date(`${v}T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" }), lastDay = (v: string) => { const [y, mo] = v.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
  const gap = (n: number) => n === 0 ? <span className="text-ok">{m(0)}</span> : <span className={n < 0 ? "font-medium text-danger" : "font-medium text-warn"}>{n > 0 ? "+" : "−"}{m(Math.abs(n))} <span className="text-xs">{n < 0 ? tr("short") : tr("over")}</span></span>;
  return (
    <div className="space-y-3">
      {d.missing.length > 0 && <div className="max-w-prose"><Alert tone="warn" title={tr("Yesterday's sales are still to come from {0}", d.missing.length === 1 ? d.missing[0] : tr("{0} branches", d.missing.length))}>{d.missing.length > 1 && d.missing.slice(0, 10).join(", ")}</Alert></div>}
      {may && d.branches.length > 0 && <FormCard title={tr("Send a day's sales")}><form action={submitDay} className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Branch")} name="branch_id" defaultValue={only ?? undefined} options={d.branches.map((b) => ({ value: b.id, label: b.name }))} /><Field label={tr("Day")} name="day" type="date" required max={today} defaultValue={on ?? today} /></div>
        <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-0.5 text-sm font-semibold">{tr("What the till says")}</legend><Field label={tr("Sales ({0})", ctx.company.currency)} name="gross" inputMode="decimal" required /><Field label={tr("Refunds")} name="refunds" inputMode="decimal" defaultValue="0" /></fieldset>
        <fieldset className="grid gap-2 sm:grid-cols-4"><legend className="mb-0.5 text-sm font-semibold">{tr("What was there")}</legend><Field label={tr("Cash counted")} name="cash" inputMode="decimal" defaultValue="0" /><Field label={tr("Card total")} name="card" inputMode="decimal" defaultValue="0" /><Field label={tr("Other money")} name="other" inputMode="decimal" defaultValue="0" hint={tr("Delivery apps, vouchers")} /><Field label={tr("Paid out of the till")} name="paid_out" inputMode="decimal" defaultValue="0" hint={tr("Small purchases, with a receipt")} /></fieldset>
        <Field label={tr("Note")} name="note" maxLength={500} hint={tr("Needed when the money doesn't match the till. Leave the starting float out of the count.")} /><SubmitButton pending={tr("Sending…")}>{tr("Send")}</SubmitButton></form></FormCard>}
      {d.days.length === 0 ? <StateMessage title={tr("No daily sales yet")}>{tr("Each branch sends what its till took and what was counted. Any difference shows here at once.")}</StateMessage> : (
        <TableWrap label={tr("Daily sales")}><thead><tr><Th>{tr("Day")}</Th><Th>{tr("Branch")}</Th><Th num>{tr("Till, after refunds")}</Th><Th num>{tr("Cash")}</Th><Th num>{tr("Card")}</Th><Th num>{tr("Other¦money")}</Th><Th num>{tr("Paid out")}</Th><Th num>{tr("Difference")}</Th><Th>{tr("Status")}</Th></tr></thead>
          <tbody>{d.days.map((x) => <tr key={x.id}><Td className="whitespace-nowrap">{fmtDate(x.day, "UTC")}</Td><Td>{x.branch}<span className="block text-xs text-muted">{x.who ?? "—"}</span>{x.note && <span className="block max-w-[16rem] break-words text-xs">{x.note}</span>}</Td><Td num>{m(Number(x.gross) - Number(x.refunds))}</Td><Td num>{m(x.cash)}</Td><Td num>{m(x.card)}</Td><Td num>{m(x.other)}</Td><Td num>{m(x.paid_out)}</Td><Td num>{gap(Number(x.difference))}</Td>
            <Td className="min-w-[8rem]"><Status tone={TONE[x.status]}>{tr(WORD[x.status])}</Status>{x.check_note && <span className="mt-0.5 block max-w-[16rem] break-words text-xs text-muted">{x.check_note}</span>}
              {x.status === "submitted" && check && !x.mine && <form className="mt-1 flex flex-wrap items-center gap-1"><input type="hidden" name="id" value={x.id} /><SubmitButton variant="secondary" formAction={approveDay} aria-label={tr("Checked: {0}, {1}", x.branch, fmtDate(x.day, "UTC"))}>{tr("It's right")}</SubmitButton>
                <details><summary className="min-h-touch cursor-pointer content-center text-sm font-medium text-brand">{tr("Send back")}</summary><div className="space-y-1"><Field label={tr("What needs another look")} name="note" /><SubmitButton variant="secondary" formAction={returnDay}>{tr("Send back")}</SubmitButton></div></details></form>}</Td></tr>)}</tbody></TableWrap>)}
      {d.months.length > 0 && <Panel title={tr("Months, added up")}><p className="mb-1 text-sm text-muted">{tr("The monthly sales report is what royalties are worked out from. Once the month is over it can be made from the days.")}</p>
        <TableWrap label={tr("Months, added up")}><thead><tr><Th>{tr("Month")}</Th><Th>{tr("Branch")}</Th><Th num>{tr("Days in")}</Th><Th num>{tr("From the days")}</Th><Th num>{tr("Monthly report")}</Th><Th num>{tr("Difference")}</Th></tr></thead>
          <tbody>{d.months.map((x) => { const net = Number(x.gross) - Number(x.refunds); return <tr key={x.branch_id + x.month}><Td className="first-letter:uppercase">{month(x.month)}</Td><Td>{x.branch}</Td><Td num>{tr("{0} of {1}", x.days, lastDay(x.month))}</Td><Td num>{m(net)}</Td>
            <Td num>{x.reported !== null ? m(x.reported) : may && x.ended && x.back === 0 ? <form action={reportMonth}><input type="hidden" name="branch_id" value={x.branch_id} /><input type="hidden" name="month" value={x.month} /><SubmitButton variant="secondary">{tr("Make the report")}<span className="sr-only"> {x.branch}, {month(x.month)}</span></SubmitButton></form> : <span className="text-muted">{x.back > 0 ? tr("{0} sent back", x.back) : "—"}</span>}</Td><Td num>{x.reported === null ? "—" : gap(Number(x.reported) - net)}</Td></tr>; })}</tbody></TableWrap></Panel>}
    </div>
  );
}
