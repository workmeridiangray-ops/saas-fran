import { loadLocale, pageTitle, tr } from "@/lib/t";
import { redirect } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { branchOptions } from "@/lib/data/pickers";
import { Field, FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, Status } from "@/components/ui";
import { fmtDateTime, fmtDate, todayIn } from "@/lib/format";
import { sendAnnouncement, withdrawAnnouncement } from "./actions";

export const generateMetadata = pageTitle("Announcements");

export default async function Announcements({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); if (ctx.externalKind) redirect("/portal");
  const { ok, err } = await searchParams, canSend = ctx.has("edit", "organisation"), today = todayIn(ctx.company.timezone);
  const d = await asUser(ctx.user.id, async (db) => ({
    rows: await db.q<{ id: string; title: string; body: string; created_at: string; show_until: string; withdrawn: boolean; author: string | null; branches: string | null }>(
      `select a.id, a.title, a.body, a.created_at, a.show_until::text, a.withdrawn_at is not null withdrawn, p.name author, (select string_agg(b.name, ', ' order by b.name) from branches b where b.id = any (a.branch_ids)) branches
         from announcements a left join public.company_people($1) p on p.user_id = a.created_by where a.company_id = $1 and ($2 or a.withdrawn_at is null) order by a.created_at desc limit 100`, [ctx.companyId, canSend]),
    branches: canSend ? await branchOptions(db, ctx.companyId) : [] }));
  return (
    <>
      <PageHeader title={tr("Announcements")} description={tr("News for the whole company or for chosen branches. It shows on each person's home page and in their notifications.")} />
      <Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {d.rows.length === 0 ? <StateMessage title={tr("No announcements yet")}>{tr("Messages from your company appear here.")}</StateMessage> : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">{d.rows.map((a) => (
            <li key={a.id} className="p-2">
              <div className="flex flex-wrap items-start justify-between gap-1"><h2 className="text-base font-semibold">{a.title}</h2>{a.withdrawn ? <Status tone="neutral">{tr("Withdrawn")}</Status> : a.show_until < today ? <Status tone="neutral">{tr("Ended")}</Status> : null}</div>
              {a.body && <p className="mt-0.5 whitespace-pre-line break-words text-sm">{a.body}</p>}
              <p className="mt-1 text-xs text-muted">{fmtDateTime(a.created_at, ctx.company.timezone)}{a.author && ` · ${a.author}`} · {a.branches ?? tr("Everyone")} · {tr("shown until {0}", fmtDate(a.show_until))}</p>
              {canSend && !a.withdrawn && a.show_until >= today && <form action={withdrawAnnouncement} className="mt-1"><input type="hidden" name="id" value={a.id} /><SubmitButton variant="secondary" pending="…">{tr("Withdraw")}<span className="sr-only"> {a.title}</span></SubmitButton></form>}
            </li>))}</ul>
        )}
        {canSend && <FormCard title={tr("Send an announcement")}>
          <form action={sendAnnouncement} className="space-y-2">
            <Field label={tr("Title")} name="title" required minLength={3} maxLength={160} /><TextArea label={tr("Message")} name="body" rows={5} maxLength={4000} />
            <Field label={tr("Show until")} name="until" type="date" required min={today} defaultValue={new Date(Date.parse(today) + 7 * 86400_000).toISOString().slice(0, 10)} />
            <fieldset className="group"><legend className="mb-0.5 text-sm font-medium">{tr("Who sees it")}</legend>
              <label className="flex min-h-touch items-center gap-1 text-sm"><input type="radio" name="who" value="all" defaultChecked /> {tr("Everyone in the company")}</label>
              {d.branches.length > 0 && <><label className="flex min-h-touch items-center gap-1 text-sm"><input type="radio" name="who" value="some" /> {tr("People at these branches")}</label>
                <div className="hidden max-h-[16rem] overflow-y-auto rounded-md border border-line px-1.5 group-has-[[value=some]:checked]:block">{d.branches.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="branch_ids" value={b.id} /> {b.name}</label>)}</div>
                <p className="text-xs text-muted">{tr("People who work across the whole company see it too.")}</p></>}
            </fieldset>
            <SubmitButton pending={tr("Sending…")}>{tr("Send")}</SubmitButton>
          </form>
        </FormCard>}
      </div>
    </>
  );
}
