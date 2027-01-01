import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addEnquiry, approveCampaign, closeCampaign, sendBack, sendForReview, updateEnquiry } from "../actions";
import { Attachments } from "@/components/records/Attachments";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, ButtonLink, PageHeader, Panel, Status, TableWrap, Td, Th } from "@/components/ui";
import { phase, type Step } from "@/lib/rules/campaigns";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, titleCase } from "@/lib/format";

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { module: "marketing", what: tr("campaigns") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const c = await db.one<{ id: string; name: string; brief: string; starts_on: string; ends_on: string; budget_minor: string | null; steps: Step[]; status: string; review_note: string | null; brand: string | null; created_by: string; central: boolean; sole: boolean }>("select c.*, to_char(c.starts_on,'YYYY-MM-DD') starts_on, to_char(c.ends_on,'YYYY-MM-DD') ends_on, b.name brand, app.has_perm(c.company_id,'marketing','edit') central, app.sole_member(c.company_id) sole from campaigns c left join brands b on b.id = c.brand_id where c.id = $1 and c.company_id = $2", [id, ctx.companyId]); if (!c) return null;
    return { c, parts: await db.q<{ id: string; branch_id: string; branch: string; status: string; change_status: string; done: Record<string, unknown>; leads: number | null; sales_minor: string | null; spend_minor: string | null; results_at: string | null }>("select p.*, b.name branch from campaign_branches p join branches b on b.id = p.branch_id where p.campaign_id = $1 order by b.name", [id]),
      enquiries: await db.q<{ id: string; name: string; contact: string; note: string; status: string; branch_id: string | null }>("select id, name, contact, note, status, branch_id from campaign_enquiries where campaign_id = $1 order by (status in ('won','lost')), created_at desc limit 200", [id]) };
  });
  if (!d) notFound(); const { c, parts } = d, today = new Date().toLocaleDateString("en-CA", { timeZone: ctx.company.timezone }), p = phase(c, today), live = c.status === "approved" || c.status === "closed", money = (n: string | null) => (n === null ? "—" : formatMinor(Number(n), ctx.company.currency));
  const mayApprove = c.status === "in_review" && ctx.has("approve", "marketing") && (c.created_by !== ctx.user.id || c.sole), branchOpts = parts.map((x) => ({ value: x.branch_id, label: x.branch }));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/campaigns" className="text-brand underline">{tr("Campaigns")}</Link> / {c.name}</nav>
      <PageHeader title={c.name} description={tr("{0} to {1}{2}{3}", fmtDate(c.starts_on), fmtDate(c.ends_on), c.brand ? ` · ${c.brand}` : "", c.budget_minor ? tr(" · budget {0}", money(c.budget_minor)) : "")} actions={<>{c.status === "draft" && c.central && <ButtonLink href={`/campaigns/${id}/edit`}>{tr("Edit")}</ButtonLink>}<Status tone={p === "Running" ? "ok" : p === "In review" ? "warn" : "info"}>{tr(p)}</Status></>} />
      <Flash ok={ok} err={err} />
      {c.status === "draft" && c.review_note && <div className="mb-2 max-w-prose"><Alert tone="warn" title={tr("Sent back")}>{c.review_note}</Alert></div>}
      {c.status === "draft" && c.central && <form action={sendForReview} className="mb-3"><input type="hidden" name="id" value={id} /><SubmitButton pending={tr("Sending…")}>{tr("Send for approval")}</SubmitButton></form>}
      {c.status === "in_review" && !mayApprove && <p className="mb-3 text-sm text-muted">{tr("Waiting for someone other than the author to approve it.")}</p>}
      {mayApprove && <form className="mb-3 flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={id} /><button formAction={approveCampaign} className="min-h-touch rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Approve and send to branches")}</button><input name="note" aria-label={tr("What needs to change")} placeholder={tr("What needs to change")} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm" /><button formAction={sendBack} className="min-h-touch rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Send back")}</button></form>}
      {(p === "Ended" || p === "Running") && c.central && <form action={closeCampaign} className="mb-3"><input type="hidden" name="id" value={id} /><SubmitButton variant="secondary" pending="…">{tr("Close campaign")}</SubmitButton></form>}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Brief")}><p className="whitespace-pre-line text-sm">{c.brief || tr("No brief yet.")}</p>{c.steps.length > 0 && <><h3 className="mt-2 text-sm font-semibold">{tr("What each branch does")}</h3><ol className="list-decimal pl-3 text-sm">{c.steps.map((s) => <li key={s.id}>{s.text}{s.proof && <span className="text-muted"> {tr("(with proof)")}</span>}</li>)}</ol></>}</Panel>
        <Attachments ctx={ctx} table="campaigns" id={id} back={`/campaigns/${id}`} canUpload={c.central && c.status !== "closed"} title={tr("Files for branches")} />
      </div>
      <h2 className="mb-1 mt-4 text-sm font-semibold text-muted">{tr("Branches")}</h2>
      <TableWrap label={tr("Branches taking part")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Taking part")}</Th><Th num>{tr("Steps done")}</Th><Th num>{tr("Enquiries")}</Th><Th num>{tr("Sales")}</Th><Th num>{tr("Spend")}</Th></tr></thead><tbody>{parts.map((x) => <tr key={x.id}><Td>{live ? <Link className="font-medium text-brand" href={`/campaigns/${id}/branch/${x.id}`}>{x.branch}</Link> : x.branch}</Td><Td>{live ? <Status tone={x.status === "accepted" ? "ok" : x.status === "declined" ? "danger" : "neutral"}>{x.status === "invited" ? tr("Not answered") : tr(titleCase(x.status))}</Status> : "—"}{x.change_status === "requested" && <span className="block text-xs text-warn">{tr("Change to decide")}</span>}</Td><Td num>{tr("{0} of {1}", Object.keys(x.done).length, c.steps.length)}</Td><Td num>{x.leads ?? "—"}</Td><Td num>{money(x.sales_minor)}</Td><Td num>{money(x.spend_minor)}</Td></tr>)}</tbody></TableWrap>
      {live && <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Enquiries")}>{d.enquiries.length === 0 ? <p className="text-sm text-muted">{tr("None recorded yet.")}</p> : <ul className="divide-y divide-line">{d.enquiries.map((e) => <li key={e.id} className="py-1.5 text-sm"><span className="font-medium">{e.name}</span> · {e.contact}{e.note && <span className="block text-muted">{e.note}</span>}
          {ctx.has("edit", "marketing") && <form key={e.status + e.branch_id} action={updateEnquiry} className="mt-1 flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="campaign_id" value={id} /><Select label={tr("Branch for {0}", e.name)} name="branch_id" placeholder={tr("Not given to a branch")} options={branchOpts} defaultValue={e.branch_id ?? ""} /><Select label={tr("Status")} name="status" options={["new", "contacted", "won", "lost"].map((s) => ({ value: s, label: tr(titleCase(s)) }))} defaultValue={e.status} /><SubmitButton variant="secondary" pending="…">{tr("Update")}</SubmitButton></form>}</li>)}</ul>}</Panel>
        {ctx.has("create", "marketing") && <FormCard title={tr("Add an enquiry")}><form action={addEnquiry} className="space-y-2"><input type="hidden" name="campaign_id" value={id} /><Field label={tr("Name")} name="name" required maxLength={120} /><Field label={tr("Phone or email")} name="contact" required maxLength={200} /><Select label={tr("Give it to")} name="branch_id" placeholder={tr("Decide later")} options={branchOpts} /><Field label={tr("Note")} name="note" /><SubmitButton pending={tr("Adding…")}>{tr("Add enquiry")}</SubmitButton></form></FormCard>}</div>}
    </>
  );
}
