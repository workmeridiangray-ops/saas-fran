import { loadLocale, pageTitle, tr } from "@/lib/t";
import { redirect } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Button, PageHeader, StateMessage, Status } from "@/components/ui";
import { FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { fmtDateTime } from "@/lib/format";
import { postHandover, readHandover } from "./actions";

export const generateMetadata = pageTitle("Handover");

export default async function Handover({ searchParams }: { searchParams: Promise<{ branch?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); if (ctx.externalKind) redirect("/portal"); const denied = guard(ctx, "tasks", { module: "tasks", what: tr("tasks") }); if (denied) return denied;
  const { branch: asked, ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => {
    const branches = await db.q<{ id: string; name: string; timezone: string }>("select id, name, timezone from public.my_branches($1)", [ctx.companyId]), at = branches.find((b) => b.id === asked) ?? branches[0];
    return { branches, at, notes: at ? await db.q<{ id: string; body: string; urgent: boolean; author: string | null; mine: boolean; created_at: string; readers: string | null; read: boolean }>(
      `select h.id, h.body, h.urgent, p.name author, h.author_id = $3 mine, h.created_at, (select string_agg(x.name, ', ' order by r.at) from handover_reads r join public.company_people($1) x on x.user_id = r.user_id where r.note_id = h.id) readers, exists (select 1 from handover_reads r where r.note_id = h.id and r.user_id = $3) read
         from handover_notes h left join public.company_people($1) p on p.user_id = h.author_id where h.company_id = $1 and h.branch_id = $2 and h.created_at > now() - interval '30 days' order by h.created_at desc limit 100`, [ctx.companyId, at.id, ctx.user.id]) : [] }; });
  return (
    <>
      <PageHeader title={tr("Handover")} description={tr("What the next shift needs to know. Notes stay here for 30 days and show who has read them.")} />
      <Flash ok={ok} err={err} />
      {!d.at ? <StateMessage title={tr("No branches yet")}>{tr("Handover notes belong to a branch. Add one first.")}</StateMessage> : <>
        {d.branches.length > 1 && <form className="mb-2 flex items-end gap-1"><div><label htmlFor="ho-branch" className="mb-0.5 block text-xs font-medium text-muted">{tr("Branch")}</label><select id="ho-branch" name="branch" defaultValue={d.at.id} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm">{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div><Button type="submit">{tr("Show")}</Button></form>}
        <div className="grid items-start gap-3 xl:grid-cols-2">
          <FormCard title={tr("Leave a note at {0}", d.at.name)}><form action={postHandover} className="space-y-2"><input type="hidden" name="branch_id" value={d.at.id} /><TextArea label={tr("Note")} name="body" rows={5} required maxLength={4000} hint={tr("For example: what broke, what ran out, who is calling back.")} /><label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="urgent" /> {tr("Urgent")}</label><SubmitButton pending={tr("Saving…")}>{tr("Leave note")}</SubmitButton></form></FormCard>
          {d.notes.length === 0 ? <StateMessage title={tr("No notes yet")}>{tr("Notes from earlier shifts appear here, newest first.")}</StateMessage> : <ul className="space-y-1.5">{d.notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-line bg-surface p-2"><p className="flex flex-wrap items-center gap-1 text-xs text-muted"><span className="font-medium text-ink">{n.author ?? "—"}</span> {fmtDateTime(n.created_at, d.at!.timezone)}{n.urgent && <Status tone="warn">{tr("Urgent")}</Status>}</p><p className="mt-0.5 whitespace-pre-line break-words text-sm">{n.body}</p>
              <p className="mt-1 text-xs text-muted">{n.readers ? tr("Read by {0}", n.readers) : tr("Nobody has marked this as read yet.")}</p>{!n.read && !n.mine && <form action={readHandover} className="mt-1"><input type="hidden" name="id" value={n.id} /><input type="hidden" name="branch_id" value={d.at!.id} /><SubmitButton variant="secondary" pending="…">{tr("I've read this")}</SubmitButton></form>}</li>))}</ul>}
        </div></>}
    </>
  );
}
