import { tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import { Panel, StateMessage, Status } from "@/components/ui";
import { Field } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { dateLocale, fmtDateTime } from "@/lib/format";
import { closeMonth, reopenMonth } from "./actions";

interface Month { month: string; id: string | null; closed_at: string | null; who: string | null; reported: number; unfinished: number; undrafted: number }
/** The last twelve ended months: what is still open in each, and closing it. */
export async function MonthEnd({ ctx }: { ctx: Ctx }) {
  const d = await asUser(ctx.user.id, async (db) => ({
    branches: Number((await db.one<{ n: string }>("select count(*) n from branches where company_id = $1 and status = 'active'", [ctx.companyId]))!.n),
    log: await db.q<{ month: string; reopened_at: string; who: string | null; reopen_reason: string }>("select c.month::text, c.reopened_at, p.name who, c.reopen_reason from period_closes c left join public.company_people($1) p on p.user_id = c.reopened_by where c.company_id = $1 and c.reopened_at is not null order by c.reopened_at desc limit 20", [ctx.companyId]),
    months: await db.q<Month>(`select g.m::date::text as month, c.id, c.closed_at, p.name who, (select count(*)::int from sales_reports s where s.company_id = $1 and s.period = g.m::date) reported,
        (select count(*)::int from statements s where s.company_id = $1 and s.period = g.m::date and s.status in ('draft','in_review','approved')) unfinished,
        (select count(*)::int from sales_reports s join branches b on b.id = s.branch_id where s.company_id = $1 and s.period = g.m::date and b.partner_id is not null and not exists (select 1 from statements t where t.branch_id = s.branch_id and t.period = s.period and t.status <> 'void')) undrafted
      from generate_series(date_trunc('month', app.today($1)) - interval '12 months', date_trunc('month', app.today($1)) - interval '1 month', interval '1 month') g(m)
      left join period_closes c on c.company_id = $1 and c.month = g.m::date and c.reopened_at is null left join public.company_people($1) p on p.user_id = c.closed_by order by g.m desc`, [ctx.companyId]) }));
  const name = (m: string) => new Date(`${m}T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" }), may = ctx.has("approve", "royalties");
  const rows = d.months.filter((m, i) => i < 2 || m.id || m.reported > 0);
  return (
    <div className="grid items-start gap-3 xl:grid-cols-[2fr_1fr]">
      <Panel title={tr("Close a month")}><p className="mb-1 text-sm text-muted">{tr("After a month is closed, nobody can add or change its sales reports, statements or payments. You can reopen it with a reason.")}</p>
        {rows.length === 0 ? <StateMessage title={tr("No months yet")}>{tr("Months appear here once they've ended.")}</StateMessage> : <ul className="divide-y divide-line">{rows.map((m) => <li key={m.month} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
          <div className="min-w-0"><h3 className="font-medium first-letter:uppercase">{name(m.month)}</h3>
            {m.id ? <p className="text-xs text-muted">{tr("Closed by {0}, {1}", m.who ?? "—", fmtDateTime(m.closed_at!, ctx.company.timezone))}</p> : <ul className="text-xs text-muted"><li>{tr("{0} of {1} branches have reported sales", m.reported, d.branches)}</li>{m.undrafted > 0 && <li className="text-warn">{tr("{0} franchise reports have no statement yet", m.undrafted)}</li>}{m.unfinished > 0 && <li className="text-warn">{tr("{0} statements aren't issued yet, so it can't be closed", m.unfinished)}</li>}</ul>}</div>
          {m.id ? <div className="flex flex-wrap items-end gap-1"><Status tone="ok">{tr("Closed")}</Status>{may && <details><summary className="min-h-touch cursor-pointer py-1 text-sm text-brand">{tr("Reopen")}<span className="sr-only"> {name(m.month)}</span></summary><form action={reopenMonth} className="space-y-1"><input type="hidden" name="id" value={m.id} /><Field label={tr("Why")} name="reason" required /><SubmitButton variant="secondary">{tr("Reopen month")}</SubmitButton></form></details>}</div>
            : may && m.unfinished === 0 && <form action={closeMonth}><input type="hidden" name="month" value={m.month.slice(0, 7)} /><SubmitButton variant="secondary">{tr("Close month")}<span className="sr-only"> {name(m.month)}</span></SubmitButton></form>}</li>)}</ul>}</Panel>
      {d.log.length > 0 && <Panel title={tr("Reopened")}><ul className="divide-y divide-line">{d.log.map((l, i) => <li key={i} className="py-1 text-sm"><span className="font-medium first-letter:uppercase">{name(l.month)}</span><span className="block break-words text-muted">{l.reopen_reason}</span><span className="block text-xs text-muted">{l.who ?? "—"}, {fmtDateTime(l.reopened_at, ctx.company.timezone)}</span></li>)}</ul></Panel>}
    </div>
  );
}
