import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { acknowledge, archiveDocument, publishVersion, saveAudience, saveVersion } from "../actions";
import { Audience } from "../Audience";
import { audienceOptions } from "@/lib/data/pickers";
import { diffLines } from "@/lib/rules/diff";
import { Attachments } from "@/components/records/Attachments";
import { TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";

export default async function DocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; compare?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "documents", { module: "documents", what: tr("knowledge") }); if (denied) return denied;
  const { id } = await params; const { v, compare, ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const canTrack = ctx.has("edit", "documents");
  const d = await asUser(ctx.user.id, async (db) => {
    const doc = await db.one<{ id: string; title: string; kind: string; status: string; current_version: number; branch_ids: string[]; role_ids: string[]; effective_on: string | null; course_id: string | null }>("select id, title, kind, status, current_version, branch_ids, role_ids, effective_on::text, course_id from documents where id = $1", [id]);
    if (!doc) return null;
    const versions = await db.q<{ version: number; body: string; published: boolean; created_at: string; who: string | null }>("select v.version, v.body, v.published, v.created_at, coalesce(nullif(p.display_name,''), p.email) who from document_versions v left join profiles p on p.id = v.created_by where v.document_id = $1 order by v.version desc", [id]);
    return { doc, versions, who: await audienceOptions(db, ctx.companyId), mine: !!(await db.one("select 1 from acknowledgements where document_id = $1 and version = $2 and user_id = $3", [id, doc.current_version, ctx.user.id])),
      acks: await db.q<{ name: string; at: string }>("select coalesce(nullif(p.display_name,''), p.email) name, a.at from acknowledgements a join profiles p on p.id = a.user_id where a.document_id = $1 and a.version = $2 order by a.at", [id, doc.current_version]),
      // Only people who manage documents can see everyone's acknowledgements, so only they get the tracker.
      pending: canTrack ? await db.q<{ name: string }>("select cp.name from public.document_people($1) cp where not exists (select 1 from acknowledgements a where a.document_id = $1 and a.version = $2 and a.user_id = cp.user_id) order by 1", [id, doc.current_version]) : [] };
  });
  if (!d) notFound(); const { doc } = d; const canEdit = ctx.has("edit", "documents");
  const shown = d.versions.find((x) => String(x.version) === v) ?? d.versions.find((x) => x.version === doc.current_version) ?? d.versions[0]!;
  const latest = d.versions[0]!; const iAcked = d.mine;
  const other = d.versions.find((x) => String(x.version) === compare && x.version !== shown.version); const [from, to] = other ? [other, shown].sort((a, b) => a.version - b.version) as [typeof shown, typeof shown] : [null, null];
  const names = [...d.who.branches.filter((b) => doc.branch_ids.includes(b.id)), ...d.who.roles.filter((r) => doc.role_ids.includes(r.id)).map((r) => ({ ...r, name: tr(r.name) }))].map((x) => x.name), limited = doc.branch_ids.length + doc.role_ids.length > 0;
  const canAck = doc.status === "published" && shown.version === doc.current_version;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/knowledge" className="text-brand underline">{tr("Knowledge")}</Link> / {doc.title}</nav>
      <PageHeader title={doc.title} description={tr("{0} · showing v{1}{2} · live version v{3}", tr(titleCase(doc.kind)), shown.version, shown.published ? tr(" (published)") : tr(" (draft)"), doc.current_version)} actions={<Status tone={doc.status === "published" ? "ok" : "neutral"}>{tr(titleCase(doc.status))}</Status>} />
      <Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-2">
          {from && to && <Panel title={tr("What changed from v{0} to v{1}", from.version, to.version)}><p className="mb-1 text-sm"><Link className="font-medium text-brand" href={`/knowledge/${id}?v=${shown.version}`}>{tr("Stop comparing")}</Link></p><div className="max-w-prose text-sm leading-relaxed">{diffLines(from.body, to.body).map((l, i) => l.kind === "same" ? <p key={i} className="min-h-[1.25rem] whitespace-pre-wrap px-1">{l.text}</p> : l.kind === "gone" ? <p key={i} className="whitespace-pre-wrap border-l-2 border-danger bg-danger-bg px-1"><span className="sr-only">{tr("Removed:")} </span><del>{l.text || " "}</del></p> : <p key={i} className="whitespace-pre-wrap border-l-2 border-ok bg-ok-bg px-1"><span className="sr-only">{tr("Added:")} </span><ins className="no-underline">{l.text || " "}</ins></p>)}</div></Panel>}
          <Panel>{(limited || doc.effective_on) && <p className="mb-2 text-sm text-muted">{[limited && tr("For: {0}", names.join(", ") || tr("some branches or roles")), doc.effective_on && tr("Takes effect on {0}", fmtDate(doc.effective_on))].filter(Boolean).join(" · ")}</p>}<article className="max-w-prose whitespace-pre-wrap text-base leading-relaxed">{shown.body}</article>
            <p className="mt-2 text-xs text-muted">{tr("v{0} by {1}, {2}", shown.version, shown.who ?? "—", fmtDateTime(shown.created_at, ctx.company.timezone))}</p></Panel>
          {canAck && <Panel title={tr("Read and acknowledge")}>{iAcked ? <p className="text-sm text-ok">{tr("You've acknowledged this version.")}</p> : <form action={acknowledge}><input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={shown.version} /><p className="mb-1 text-sm">{tr("I have read and understood this document.")}</p><SubmitButton pending={tr("Recording…")}>{tr("Acknowledge")}</SubmitButton></form>}</Panel>}
          <Attachments ctx={ctx} table="documents" id={id} back={`/knowledge/${id}`} title={tr("Files to download")} canUpload={canEdit && doc.status !== "archived"} />
          {canEdit && doc.status !== "archived" && <Panel title={tr("Edit (creates a new draft version)")}><form action={saveVersion} className="space-y-1.5"><input type="hidden" name="id" value={id} /><TextArea label={tr("Content")} name="body" rows={10} defaultValue={latest.body} /><SubmitButton variant="secondary" pending={tr("Saving…")}>{tr("Save as new version")}</SubmitButton></form></Panel>}
        </div>
        <div className="space-y-2">
          <Panel title={tr("Versions")}><ul className="space-y-0.5">{d.versions.map((x) => <li key={x.version} className="text-sm"><Link className={`font-medium ${x.version === shown.version ? "" : "text-brand"}`} href={`/knowledge/${id}?v=${x.version}`}>v{x.version}</Link> <span className="text-xs text-muted">{x.published ? (x.version === doc.current_version ? tr("live") : tr("published earlier")) : tr("draft")}</span>{x.version !== shown.version && <> <Link className="text-brand" href={`/knowledge/${id}?v=${shown.version}&compare=${x.version}`}>{tr("Compare")}<span className="sr-only"> v{x.version}</span></Link></>}</li>)}</ul>
            {canEdit && !shown.published && doc.status !== "archived" && <form action={publishVersion} className="mt-2"><input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={shown.version} />{doc.course_id && ctx.has("assign", "training") && <label className="mb-1 flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="retrain" />{tr("Ask them to take the course again")}</label>}<SubmitButton pending={tr("Publishing…")}>{tr("Publish v{0}", shown.version)}</SubmitButton><p className="mt-1 text-xs text-muted">{tr("The people it's for are notified and asked to acknowledge. The previous version is replaced.")}</p></form>}</Panel>
          {doc.status === "published" && canTrack && <Panel title={tr("Acknowledgements (v{0})", doc.current_version)}><p className="text-sm"><strong>{d.acks.length}</strong> {tr("of {0}", d.acks.length + d.pending.length)}</p>
            {d.pending.length > 0 && <details className="mt-1 text-sm"><summary className="cursor-pointer font-medium text-brand">{tr("Not yet acknowledged ({0})", d.pending.length)}</summary><ul className="mt-0.5 list-disc pl-3">{d.pending.map((p, i) => <li key={i}>{p.name}</li>)}</ul></details>}</Panel>}
          {canEdit && doc.status !== "archived" && <Panel title={tr("Who it's for")}><form action={saveAudience} className="space-y-2"><input type="hidden" name="id" value={id} /><Audience {...d.who} value={doc} /><SubmitButton variant="secondary" pending={tr("Saving…")}>{tr("Save")}</SubmitButton></form></Panel>}
          {canEdit && doc.status !== "archived" && <form action={archiveDocument}><input type="hidden" name="id" value={id} /><SubmitButton variant="danger" pending={tr("Archiving…")}>{tr("Archive document")}</SubmitButton></form>}
        </div>
      </div>
    </>
  );
}
