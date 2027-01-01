import { branchOptions, departmentOptions } from "@/lib/data/pickers";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { approveRequest, cancelRequest, deleteRule, rejectRequest, saveRule } from "./actions";
import { Attachments } from "@/components/records/Attachments";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Alert, PageHeader, Panel, StateMessage, Status, type Tone } from "@/components/ui";
import { Flash } from "@/components/ui/flash";
import { formatMinor } from "@/lib/rules/money";
import { isVisible, showValue, type CustomValues } from "@/lib/rules/studio";
import { loadFields } from "@/lib/studio";
import { fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Approvals");
const TONE: Record<string, Tone> = { pending: "info", approved: "ok", rejected: "danger", cancelled: "neutral" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ open?: string; tab?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "approvals", { what: tr("approvals") }); if (denied) return denied;
  const { open, tab = "inbox", ok, err } = await searchParams;
  const money = (n: number) => formatMinor(n, ctx.company.currency);

  if (tab === "rules") {
    const d = await asUser(ctx.user.id, async (db) => ({
      rules: await db.q<{ id: string; name: string; kind: string; min_amount_minor: string | null; max_amount_minor: string | null; branch_ids: string[]; department_ids: string[]; steps: { label: string }[] }>("select id, name, kind, min_amount_minor, max_amount_minor, branch_ids, department_ids, steps from approval_rules where company_id = $1 order by kind, min_amount_minor nulls first", [ctx.companyId]),
      branches: await branchOptions(db, ctx.companyId), departments: await departmentOptions(db, ctx.companyId),
      roles: await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 order by name", [ctx.companyId]),
    }));
    const canConfig = ctx.has("configure", "approvals"); const roleOpts = d.roles.map((r) => ({ value: r.id, label: tr(r.name) })), places = (r: { branch_ids: string[]; department_ids: string[] }) => [...r.branch_ids.map((x) => d.branches.find((b) => b.id === x)?.name ?? "—"), ...r.department_ids.map((x) => d.departments.find((b) => b.id === x)?.name ?? "—")].join(", ");
    return (
      <>
        <PageHeader title={tr("Approval rules")} description={tr("Who must approve what. The most specific matching rule wins.")} actions={<Link href="/approvals" className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Back to inbox")}</Link>} />
        <Flash ok={ok} err={err} />
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title={tr("Current rules")}><ul className="divide-y divide-line">{d.rules.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-1 py-1 text-sm"><span><span className="font-medium">{r.name}</span><span className="block text-xs text-muted">{tr(titleCase(r.kind))}{places(r) && ` · ${places(r)}`}{r.min_amount_minor !== null ? tr(" · from {0}", money(Number(r.min_amount_minor))) : ""}{r.max_amount_minor !== null ? tr(" · up to {0}", money(Number(r.max_amount_minor))) : ""} · {r.steps.map((s) => tr(s.label)).join(" → ")}</span></span>
              {canConfig && <form action={deleteRule}><input type="hidden" name="id" value={r.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}</SubmitButton></form>}</li>))}</ul></Panel>
          {canConfig && <FormCard title={tr("Add a rule")}><form action={saveRule} className="space-y-2">
            <Field label={tr("Name")} name="name" required /><Select label={tr("Applies to")} name="kind" options={[{ value: "purchase", label: tr("Purchase requests") }]} />
            <div className="grid grid-cols-2 gap-2"><Field label={tr("From amount ({0})", ctx.company.currency)} name="min" type="number" step="0.01" min="0" /><Field label={tr("Up to amount")} name="max" type="number" step="0.01" min="0" /></div>
            {([[tr("Only these branches"), "branch_ids", d.branches], [tr("Only these departments"), "department_ids", d.departments]] as const).map(([label, name, list]) => list.length > 0 && <details key={name}><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{label}</summary><div className="grid gap-0.5 sm:grid-cols-2">{list.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name={name} value={b.id} />{b.name}</label>)}</div></details>)}
            <Select label={tr("Step 1 approver")} name="step1" options={roleOpts} /><Select label={tr("Step 2 (optional)")} name="step2" options={roleOpts} placeholder={tr("None")} /><Select label={tr("Step 3 (optional)")} name="step3" options={roleOpts} placeholder={tr("None")} />
            <Field label={tr("Priority")} name="priority" type="number" defaultValue="1" hint={tr("Breaks ties between equally specific rules.")} /><SubmitButton>{tr("Add rule")}</SubmitButton></form></FormCard>}
        </div>
      </>
    );
  }

  const d = await asUser(ctx.user.id, async (db) => {
    const list = await db.q<{ id: string; title: string; kind: string; status: string; amount_minor: string; branch: string | null; department: string | null; requester_id: string; requester: string | null; created_at: string; current_step: number; steps: { role_id: string; label: string }[]; subject_id: string; to_status: string | null }>(
      `select r.id, r.title, r.kind, r.status, r.amount_minor, b.name branch, (select name from departments where id = r.department_id) department, r.requester_id, coalesce(nullif(p.display_name,''), p.email) requester, r.created_at, r.current_step, r.steps, r.subject_id, r.to_status
         from approval_requests r left join branches b on b.id = r.branch_id left join profiles p on p.id = r.requester_id
        where r.company_id = $1 and ($2 = 'inbox' and r.status = 'pending' or $2 = 'mine' and r.requester_id = $3 or $2 = 'decided' and r.status <> 'pending')
        order by r.created_at desc limit 100`, [ctx.companyId, tab, ctx.user.id]);
    const sel = list.find((r) => r.id === open) ?? list[0] ?? null;
    if (!sel) return { list, sel: null, history: [], lines: [], solo: false, rec: null, defs: [] };
    const history = await db.q<{ step: number; outcome: string; reason: string | null; decided_at: string; who: string | null; behalf: string | null }>("select d.step, d.outcome, d.reason, d.decided_at, coalesce(nullif(p.display_name,''), p.email) who, (select c.name from public.company_people(d.company_id) c where c.user_id = d.on_behalf_of) behalf from approval_decisions d left join profiles p on p.id = d.decided_by where d.request_id = $1 order by d.decided_at", [sel.id]);
    const lines = sel.kind === "purchase" ? await db.q<{ name: string; qty: string; unit_price_minor: string }>("select i.name, l.qty, l.unit_price_minor from requisition_lines l join catalog_items i on i.id = l.item_id where l.requisition_id = $1", [sel.subject_id]) : [];
    const rec = sel.kind === "record" ? await db.one<{ slug: string; record_type_id: string; number: string; title: string; status: string; custom: CustomValues }>("select * from public.approval_record($1)", [sel.id]) : null, defs = rec ? await loadFields(db, ctx.companyId, "records", rec.record_type_id) : [];
    const solo = (await db.one<{ s: boolean }>("select app.sole_member($1) s", [ctx.companyId]))!.s;   // same rule the database applies to self-approval
    return { list, sel, history, lines, solo, rec, defs };
  });
  const sel = d.sel, cost = (a: { kind: string; amount_minor: string }) => (a.kind === "record" && Number(a.amount_minor) === 0 ? null : money(Number(a.amount_minor)));
  const tabLink = (k: string, l: string) => <Link key={k} href={`/approvals?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  return (
    <>
      <PageHeader title={tr("Approvals")} description={tr("Review the request, evidence and impact together, then decide.")} actions={<>{ctx.has("approve", "approvals") && <Link href="/approvals/cover" className="inline-flex min-h-touch items-center px-1 text-sm font-medium text-brand">{tr("Cover while away")}</Link>}{ctx.has("configure", "approvals") && <Link href="/approvals?tab=rules" className="inline-flex min-h-touch items-center px-1 text-sm font-medium text-brand">{tr("Approval rules")}</Link>}</>} />
      <Flash ok={ok} err={err} />
      <div className="mb-2 flex flex-wrap gap-1">{tabLink("inbox", tr("Waiting"))}{tabLink("mine", tr("My requests"))}{tabLink("decided", tr("Decided"))}</div>
      {!sel ? <StateMessage title={tab === "inbox" ? tr("Nothing is waiting for a decision") : tr("Nothing here yet")}>{tr("Requests that need approval, such as purchase requests or your own records, appear here with their evidence and history.")}</StateMessage> : (
        <div className="grid gap-3 lg:grid-cols-[20rem_1fr]">
          <nav aria-label={tr("Requests")}><ul className="space-y-1">{d.list.map((a) => (
            <li key={a.id}><Link href={`/approvals?tab=${tab}&open=${a.id}`} aria-current={a.id === sel.id ? "page" : undefined} className={`block rounded-md border p-1.5 ${a.id === sel.id ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-sunken"}`}>
              <span className="flex items-baseline justify-between gap-1"><span className="text-sm font-medium">{a.title}</span>{cost(a) && <span className="num text-sm">{cost(a)}</span>}</span>
              <span className="text-xs text-muted">{[a.branch ?? tr("Company"), a.department].filter(Boolean).join(", ")} · {a.requester ?? "—"} · {tr(titleCase(a.status))}</span></Link></li>))}</ul></nav>
          <article aria-labelledby="req-title" className="space-y-2">
            <Panel>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="text-xs text-muted">{tr("{0} · requested {1}", tr(titleCase(sel.kind)), fmtDateTime(sel.created_at, ctx.company.timezone))}</p><h2 id="req-title" className="text-xl font-semibold">{sel.title}</h2><p className="text-sm text-muted">{tr("{0} · by {1}", sel.branch ?? tr("Company-wide"), sel.requester ?? "—")}</p></div>
                <Status tone={TONE[sel.status] ?? "neutral"}>{tr(titleCase(sel.status))}</Status></div>
              <dl className="mt-2 grid gap-2 sm:grid-cols-3">{cost(sel) && <div><dt className="text-xs text-muted">{tr("Amount")}</dt><dd className="num !text-left text-lg font-semibold">{cost(sel)}</dd></div>}
                <div><dt className="text-xs text-muted">{tr("Route")}</dt><dd className="text-sm">{sel.steps.map((s, i) => <span key={i} className={i === sel.current_step && sel.status === "pending" ? "font-semibold" : "text-muted"}>{i > 0 && " → "}{tr(s.label)}</span>)}</dd></div>
                {sel.kind === "purchase" && <div><dt className="text-xs text-muted">{tr("Record")}</dt><dd className="text-sm"><Link className="font-medium text-brand" href={`/purchasing/${sel.subject_id}`}>{tr("Open requisition")}</Link></dd></div>}
                {d.rec && <div><dt className="text-xs text-muted">{tr("Record")}</dt><dd className="text-sm">{sel.status === "pending" && <>{d.rec.status} → <span className="font-medium">{sel.to_status}</span> </>}{ctx.has("view", "records") && <Link className="font-medium text-brand" href={`/records/${d.rec.slug}/${sel.subject_id}`}>{tr("Open record")}</Link>}</dd></div>}</dl>
              {d.rec && d.defs.length > 0 && <dl aria-label={tr("Details")} className="mt-2 grid gap-x-3 gap-y-1 border-t border-line pt-2 sm:grid-cols-2">{d.defs.filter((f) => isVisible(f, (k) => String(d.rec!.custom[k] ?? ""))).map((f) => <div key={f.key}><dt className="text-xs text-muted">{f.label}</dt><dd className="text-sm">{showValue(f, d.rec!.custom[f.key])}</dd></div>)}</dl>}
              {d.lines.length > 0 && <table className="mt-2 w-full text-sm"><caption className="sr-only">{tr("Requested items")}</caption><thead><tr><th scope="col" className="py-0.5 text-left text-xs text-muted">{tr("Item")}</th><th scope="col" className="num py-0.5 text-xs text-muted">{tr("Qty")}</th><th scope="col" className="num py-0.5 text-xs text-muted">{tr("Unit price")}</th></tr></thead>
                <tbody>{d.lines.map((l, i) => <tr key={i} className="border-t border-line"><td className="py-0.5">{l.name}</td><td className="num">{Number(l.qty)}</td><td className="num">{money(Number(l.unit_price_minor))}</td></tr>)}</tbody></table>}
            </Panel>
            <Attachments ctx={ctx} table="approval_requests" id={sel.id} back={`/approvals?tab=${tab}&open=${sel.id}`} canUpload={sel.status === "pending"} title={tr("Supporting evidence")} />
            <Panel title={tr("Previous decisions")}>{d.history.length === 0 ? <p className="text-sm text-muted">{tr("No decisions yet.")}</p> : <ol className="space-y-1">{d.history.map((h, i) => <li key={i} className="text-sm"><strong className="font-medium">{h.who ?? "—"}</strong>{h.behalf && ` ${tr("for {0}", h.behalf)}`}{tr(": {0} step {1}{2}", tr(titleCase(h.outcome)).toLowerCase(), h.step + 1, h.reason ? ` — “${h.reason}”` : "")} <span className="text-xs text-muted">{fmtDateTime(h.decided_at, ctx.company.timezone)}</span></li>)}</ol>}</Panel>
            {sel.status === "pending" && (sel.requester_id === ctx.user.id && !d.solo ? (
              <Panel title={tr("Your request")}><p className="mb-1 text-sm text-muted">{tr("Waiting for {0}.", tr(sel.steps[sel.current_step]?.label) ?? tr("an approver"))}</p><form action={cancelRequest}><input type="hidden" name="id" value={sel.id} /><SubmitButton variant="secondary" pending={tr("Withdrawing…")}>{tr("Withdraw request")}</SubmitButton></form></Panel>
            ) : ctx.has("approve", "approvals") ? (
              <Panel title={tr("Your decision · step {0} of {1}", sel.current_step + 1, sel.steps.length)}><form className="space-y-2"><input type="hidden" name="id" value={sel.id} />
                <TextArea label={tr("Reason")} name="reason" hint={tr("Required to reject. Kept in the audit trail.")} />
                <div className="flex flex-wrap gap-1"><button formAction={approveRequest} className="inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Approve")}</button><button formAction={rejectRequest} className="inline-flex min-h-touch items-center rounded-md border border-danger px-3 text-sm font-medium text-danger">{tr("Reject with reason")}</button></div></form></Panel>
            ) : <Alert tone="info" title={tr("You can view this request but not decide it")} />)}
          </article>
        </div>)}
    </>
  );
}
