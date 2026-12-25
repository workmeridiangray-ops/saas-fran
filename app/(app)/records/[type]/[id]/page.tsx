import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { loadType } from "../../data";
import { moveRecord, updateRecord } from "../../actions";
import { loadFields } from "@/lib/studio";
import { nextStatuses } from "@/lib/rules/records";
import type { CustomValues } from "@/lib/rules/studio";
import { CustomFields } from "@/components/studio/CustomFields";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Status } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export default async function RecordPage({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await requireCtx(); const denied = guard(ctx, "records", { what: "records" }); if (denied) return denied;
  const { type, id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const t = await loadType(db, ctx.companyId, type); if (!t) return null;
    const r = await db.one<{ id: string; number: string; title: string; status: string; custom: CustomValues; created_at: string; branch: string | null; who: string | null }>(
      "select r.id, r.number, r.title, r.status, r.custom, r.created_at, b.name branch, coalesce(p.display_name, p.email) who from records r left join branches b on b.id = r.branch_id left join profiles p on p.id = r.created_by where r.id = $1 and r.record_type_id = $2", [id, t.id]);
    return r ? { t, r, defs: await loadFields(db, ctx.companyId, "records", t.id) } : null;
  });
  if (!d) notFound();
  const { t, r } = d; const canEdit = ctx.has("edit", "records"); const moves = canEdit ? nextStatuses(t.flow, t.statuses, r.status) : [];
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-sm text-muted"><Link href={`/records/${t.slug}`} className="text-brand underline">{t.plural}</Link> / {r.number}</nav>
      <PageHeader title={r.title} description={`${r.number} · ${r.branch ?? "No branch"} · added ${fmtDateTime(r.created_at, ctx.company.timezone)}${r.who ? ` by ${r.who}` : ""}`} actions={<Status tone="info">{r.status}</Status>} />
      <Flash ok={ok} err={err} />
      {moves.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1"><span className="text-sm text-muted">Move to:</span>
          {moves.map((s) => <form key={s} action={moveRecord}><input type="hidden" name="type" value={t.slug} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={s} /><button className="min-h-touch rounded-md border border-line-strong bg-surface px-2 text-sm font-medium hover:bg-sunken">{s}</button></form>)}</div>)}
      {canEdit ? (
        <FormCard title="Details">
          <form action={updateRecord} className="space-y-2"><input type="hidden" name="type" value={t.slug} /><input type="hidden" name="id" value={r.id} />
            <Field label="Title" name="title" defaultValue={r.title} required maxLength={200} /><CustomFields defs={d.defs} values={r.custom} /><SubmitButton>Save changes</SubmitButton></form>
        </FormCard>
      ) : <FormCard title="Details"><dl className="grid gap-x-3 gap-y-1 sm:grid-cols-2">{d.defs.map((f) => <div key={f.key}><dt className="text-xs text-muted">{f.label}</dt><dd className="text-sm">{String(r.custom[f.key] ?? "—")}</dd></div>)}</dl></FormCard>}
    </>
  );
}
