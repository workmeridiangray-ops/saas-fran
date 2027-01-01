import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { openNotice, publishUpdate, removeUpdate, resolveNotice, updateNotice } from "./actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, Status } from "@/components/ui";
import { IMPACT, IMPACT_TONE, loadNotices } from "@/lib/notices";
import { fmtDate, fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Updates & status");

export default async function News({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale(); const { ok, err } = await searchParams;
  const d = await asService(async (db) => ({ open: (await loadNotices(db, 0)).filter((n) => !n.resolved_at), updates: await db.q<{ id: string; title: string; published_at: string; es: boolean }>("select id, title, published_at, title_es is not null es from product_updates order by published_at desc limit 30") }));
  return (
    <>
      <PageHeader title={tr("Updates & status")} description={tr("What everyone can read on the public pages.")} actions={<><ButtonLink href="/status">{tr("Status page")}</ButtonLink><ButtonLink href="/updates">{tr("Updates page")}</ButtonLink></>} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <div className="space-y-3">{d.open.map((n) => <Panel key={n.id} title={n.title}><Status tone={IMPACT_TONE[n.impact]}>{tr(IMPACT[n.impact])}</Status><p className="mt-0.5 text-sm text-muted">{fmtDateTime(n.starts_at)} UTC</p><ol className="mt-0.5 space-y-0.5 text-sm">{n.updates.map((u, i) => <li key={i}><span className="text-muted">{fmtDateTime(u.created_at)}</span> {u.body}</li>)}</ol>
          <form action={updateNotice} className="mt-1 space-y-1"><input type="hidden" name="id" value={n.id} /><Field label={tr("What has changed")} name="body" required /><div className="flex gap-1"><SubmitButton variant="secondary">{tr("Add update")}</SubmitButton><SubmitButton formAction={resolveNotice}>{tr("Resolved")}</SubmitButton></div></form></Panel>)}
          <FormCard title={tr("Report a problem or planned work")}><form action={openNotice} className="space-y-2"><Field label={tr("Title")} name="title" required maxLength={200} /><Select label={tr("How bad is it?")} name="impact" defaultValue="slow" options={Object.entries(IMPACT).map(([value, l]) => ({ value, label: tr(l) }))} /><TextArea label={tr("What people will notice")} name="body" rows={3} required /><Field label={tr("Starts (UTC)")} name="starts_at" type="datetime-local" hint={tr("Blank = now")} /><SubmitButton>{tr("Show on status page")}</SubmitButton></form></FormCard></div>
        <div className="space-y-3"><FormCard title={tr("Publish a product update")}><form action={publishUpdate} className="space-y-2"><Field label={tr("Title")} name="title" required maxLength={200} /><TextArea label={tr("What changed")} name="body" rows={4} required /><Field label={tr("Title in Spanish")} name="title_es" maxLength={200} /><TextArea label={tr("What changed, in Spanish")} name="body_es" rows={3} /><SubmitButton>{tr("Publish")}</SubmitButton></form></FormCard>
          <Panel title={tr("Published")}>{d.updates.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.updates.map((u) => <li key={u.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span>{u.title}<span className="block text-xs text-muted">{fmtDate(u.published_at)} · {u.es ? tr("English and Spanish") : tr("English only")}</span></span><form action={removeUpdate}><input type="hidden" name="id" value={u.id} /><SubmitButton variant="secondary" aria-label={tr("Remove {0}", u.title)}>{tr("Remove")}</SubmitButton></form></li>)}</ul>}</Panel></div>
      </div>
    </>
  );
}
