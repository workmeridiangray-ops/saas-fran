import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader, Panel, Status } from "@/components/ui";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { fmtDate, todayIn } from "@/lib/format";
import { endCover, startCover } from "./actions";

export const generateMetadata = pageTitle("Cover while away");

export default async function Cover({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "approvals", { action: "approve", what: tr("approvals") }); if (denied) return denied;
  const { ok, err } = await searchParams, today = todayIn(ctx.company.timezone);
  const d = await asUser(ctx.user.id, async (db) => ({
    people: await db.q<{ user_id: string; name: string }>("select user_id, name from public.approval_deputies($1)", [ctx.companyId]),
    rows: await db.q<{ id: string; away: string | null; deputy: string | null; from_date: string; to_date: string; note: string; ended: boolean }>(
      `select c.id, a.name away, b.name deputy, c.from_date::text, c.to_date::text, c.note, c.ended_at is not null ended from approval_cover c left join public.company_people($1) a on a.user_id = c.from_user left join public.company_people($1) b on b.user_id = c.to_user
        where c.company_id = $1 order by c.ended_at is not null, c.to_date desc limit 50`, [ctx.companyId]) }));
  return (
    <>
      <PageHeader title={tr("Cover while away")} description={tr("Let a colleague make your approval decisions for a few days. Your approval limit applies, and the record shows they decided for you.")} actions={<ButtonLink href="/approvals">{tr("Back to inbox")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <FormCard title={tr("Ask someone to cover for you")}>{d.people.length === 0 ? <p className="text-sm text-muted">{tr("Nobody else here can approve requests yet. Give a colleague a role with that permission first.")}</p> : <form action={startCover} className="space-y-2">
          <Select label={tr("Who covers")} name="to" required placeholder={tr("Choose a person")} options={d.people.map((p) => ({ value: p.user_id, label: p.name }))} hint={tr("Only people who can already approve requests are listed.")} />
          <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("First day")} name="from" type="date" required min={today} defaultValue={today} /><Field label={tr("Last day")} name="until" type="date" required min={today} /></div>
          <Field label={tr("Note for them")} name="note" maxLength={500} /><p className="text-sm text-muted">{tr("They can't decide requests you made yourself.")}</p><SubmitButton pending={tr("Saving…")}>{tr("Save cover")}</SubmitButton></form>}</FormCard>
        <Panel title={tr("Cover")}>{d.rows.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.rows.map((c) => { const over = c.ended || c.to_date < today; return (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-1 py-1 text-sm"><span><span className="font-medium">{tr("{0} covers for {1}", c.deputy ?? "—", c.away ?? "—")}</span><span className="block text-xs text-muted">{fmtDate(c.from_date)} – {fmtDate(c.to_date)}{c.note && ` · ${c.note}`}</span></span>
            <span className="flex items-center gap-1"><Status tone={over ? "neutral" : c.from_date > today ? "info" : "ok"}>{over ? tr("Ended") : c.from_date > today ? tr("Planned") : tr("Active")}</Status>{!over && <form action={endCover}><input type="hidden" name="id" value={c.id} /><SubmitButton variant="secondary" pending="…">{tr("End cover")}</SubmitButton></form>}</span></li>); })}</ul>}</Panel>
      </div>
    </>
  );
}
