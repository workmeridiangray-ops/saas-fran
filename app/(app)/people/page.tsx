import { departmentOptions } from "@/lib/data/pickers";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { inviteExternal, inviteMember, letIn, newJoinCode, revokeInvitation, stopJoinCode, turnDown, updateMember } from "./actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status, TableWrap, Td, Th, ButtonLink } from "@/components/ui";
import { fmtDate } from "@/lib/format";

export const generateMetadata = pageTitle("People & access");

export default async function People({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; edit?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "users", { module: "people", what: tr("People & access") }); if (denied) return denied;
  const { ok, err, edit } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    members: await db.q<{ id: string; user_id: string; name: string; email: string; status: string; branch_ids: string[]; brand_ids: string[]; region_ids: string[]; department_ids: string[]; limit: string | null; role_id: string | null; role: string | null }>(
      `select m.id, m.user_id, coalesce(p.display_name,'') name, coalesce(p.email,'') email, m.status, m.branch_ids, m.brand_ids, m.region_ids, m.department_ids, m.approval_limit_minor::text "limit", r.id role_id, r.name role
         from memberships m left join profiles p on p.id = m.user_id left join membership_roles mr on mr.membership_id = m.id left join roles r on r.id = mr.role_id
        where m.company_id = $1 order by m.status, p.display_name`, [ctx.companyId]),
    invites: await db.q<{ id: string; email: string; role: string; expires_at: string }>("select i.id, i.email, r.name role, i.expires_at from invitations i join roles r on r.id = i.role_id where i.company_id = $1 and i.status = 'pending' and i.expires_at > now() order by i.created_at desc", [ctx.companyId]),
    roles: await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 order by name", [ctx.companyId]),
    code: (await db.one<{ code: string }>("select code from join_codes where company_id = $1", [ctx.companyId]))?.code ?? null,
    asking: await db.q<{ id: string; name: string; email: string; note: string; created_at: string }>("select id, name, email, note, created_at from public.join_queue($1)", [ctx.companyId]),
    suppliers: await db.q<{ id: string; name: string }>("select id, name from suppliers where company_id = $1 and status = 'approved' order by name", [ctx.companyId]),
    branches: await db.q<{ id: string; name: string }>("select id, name from branches where company_id = $1 and status <> 'closed' order by name", [ctx.companyId]),
    brands: await db.q<{ id: string; name: string }>("select id, name from brands where company_id = $1 and status = 'active' order by name", [ctx.companyId]),
    departments: await departmentOptions(db, ctx.companyId),
    regions: await db.q<{ id: string; name: string }>("select id, name from regions where company_id = $1 and status = 'active' order by name", [ctx.companyId]),
  }));
  const roleOpts = d.roles.map((r) => ({ value: r.id, label: tr(r.name) }));
  const canInvite = ctx.has("create", "users"), canEdit = ctx.has("edit", "users");
  const branchName = (id: string) => d.branches.find((b) => b.id === id)?.name ?? "branch";
  const nameOf = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? "—";
  const scopeText = (m: { branch_ids: string[]; brand_ids: string[]; region_ids: string[]; department_ids: string[] }) => {
    const parts = [...m.region_ids.map((x) => tr("Region {0}", nameOf(d.regions, x))), ...m.brand_ids.map((x) => tr("Brand {0}", nameOf(d.brands, x))), ...m.branch_ids.map(branchName), ...m.department_ids.map((x) => tr("Department {0}", nameOf(d.departments, x)))];
    return parts.length ? parts.join(", ") : tr("Whole company");
  };
  const scopeFields = (cur?: { branch_ids: string[]; brand_ids: string[]; region_ids: string[]; department_ids: string[] }) => (
    <div className="space-y-1.5">
      {([[tr("Regions"), "region_ids", d.regions, cur?.region_ids], [tr("Brands"), "brand_ids", d.brands, cur?.brand_ids], [tr("Branches"), "branch_ids", d.branches, cur?.branch_ids], [tr("Departments"), "department_ids", d.departments, cur?.department_ids]] as const).map(([label, name, list, sel]) => list.length > 0 && (
        <fieldset key={name}><legend className="mb-0.5 text-sm font-medium">{label}</legend>
          <div className="grid gap-0.5 sm:grid-cols-2">{list.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name={name} value={b.id} defaultChecked={sel?.includes(b.id)} />{b.name}</label>)}</div></fieldset>))}
      <p className="text-xs text-muted">{tr("Tick nothing for the whole company. A region includes the regions beneath it. Ticking several narrows nothing further: a person must match every group you tick.")}{d.departments.length > 0 && ` ${tr("A department limits tasks, tickets, purchasing and approvals to that department's, plus whatever they raised or were given.")}`}</p>
    </div>);
  const editing = d.members.find((m) => m.id === edit);
  return (
    <>
      <PageHeader title={tr("People & access")} description={tr("Roles decide what someone can do. Branch scope decides where.")}
        actions={<>{ctx.has("configure", "users") && <ButtonLink href="/people/sso">{tr("Single sign-on")}</ButtonLink>}{canInvite && <ButtonLink href="/import?kind=people">{tr("Import")}</ButtonLink>}<ButtonLink href="/people/roles">{tr("Manage roles")}</ButtonLink></>} />
      <Flash ok={ok} err={err} />
      {canInvite && d.asking.length > 0 && <Panel title={tr("Asking to join ({0})", d.asking.length)} className="mb-3"><ul className="divide-y divide-line">{d.asking.map((a) => <li key={a.id} className="py-1.5">
        <p className="text-sm"><span className="font-medium">{a.name}</span> <span className="text-muted">{a.email} · {fmtDate(a.created_at, ctx.company.timezone)}</span></p>{a.note && <p className="text-sm text-muted">“{a.note}”</p>}
        <form className="mt-1 flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={a.id} /><Select label={tr("Role for {0}", a.name)} name="role_id" options={roleOpts} defaultValue={d.roles.find((r) => r.name === "Employee")?.id} />
          {d.branches.length > 0 && <details className="min-w-[12rem]"><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Limit to branches")}</summary>{d.branches.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="branch_ids" value={b.id} />{b.name}</label>)}</details>}
          <SubmitButton formAction={letIn} pending="…">{tr("Let in")}<span className="sr-only"> {a.name}</span></SubmitButton><SubmitButton formAction={turnDown} variant="secondary" pending="…">{tr("Decline")}<span className="sr-only"> {a.name}</span></SubmitButton></form></li>)}</ul></Panel>}
      <TableWrap label={tr("Members")}>
        <thead><tr><Th>{tr("Person")}</Th><Th>{tr("Role")}</Th><Th>{tr("Scope")}</Th><Th num>{tr("Approval limit")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Edit")}</span></Th></tr></thead>
        <tbody>{d.members.map((m) => (
          <tr key={m.id}><Td><span className="font-medium">{m.name || m.email}</span><span className="block text-xs text-muted">{m.email}</span></Td>
            <Td>{tr(m.role) ?? <span className="text-muted">{tr("No role")}</span>}</Td>
            <Td>{scopeText(m)}</Td>
            <Td num>{m.limit === null ? "—" : (Number(m.limit) / 100).toLocaleString("en", { style: "currency", currency: ctx.company.currency })}</Td>
            <Td><Status tone={m.status === "active" ? "ok" : m.status === "invited" ? "info" : "warn"}>{m.status === "active" ? tr("Active") : m.status === "invited" ? tr("Invited") : tr("Suspended")}</Status></Td>
            <Td>{canEdit && <Link className="text-sm font-medium text-brand" href={`/people?edit=${m.id}`}>{tr("Edit access")}</Link>}</Td></tr>
        ))}</tbody>
      </TableWrap>

      {editing && canEdit && (
        <FormCard title={tr("Access for {0}", editing.name || editing.email)} className="mt-3">
          <form action={updateMember} className="space-y-2">
            <input type="hidden" name="id" value={editing.id} />
            <Select label={tr("Role")} name="role_id" options={roleOpts} defaultValue={editing.role_id ?? ""} />
            {scopeFields(editing)}
            <Field label={tr("Approval limit ({0})", ctx.company.currency)} name="limit" type="number" step="0.01" min="0" defaultValue={editing.limit === null ? "" : String(Number(editing.limit) / 100)} hint={tr("The largest single request they may approve. Blank means none.")} />
            <Select label={tr("Status")} name="status" defaultValue={editing.status} options={[{ value: "active", label: tr("Active") }, { value: "suspended", label: tr("Suspended (no access; history kept)") }]} />
            <div className="flex gap-1"><SubmitButton>{tr("Save access")}</SubmitButton><Link className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand" href="/people">{tr("Cancel")}</Link></div>
          </form>
        </FormCard>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {canInvite && (
          <FormCard title={tr("Invite someone")}>
            <form action={inviteMember} className="space-y-2">
              <Field label={tr("Email")} name="email" type="email" required />
              <Select label={tr("Role")} name="role_id" options={roleOpts} />
              {scopeFields()}
              <SubmitButton pending={tr("Sending…")}>{tr("Send invitation")}</SubmitButton>
            </form>
          </FormCard>
        )}
        {canInvite && (
          <FormCard title={tr("Invite someone outside the company")}>
            <p className="text-sm text-muted">{tr("Suppliers, contractors and auditors get a simple portal and see only their own work. They never see the rest of your data.")}</p>
            <form action={inviteExternal} className="space-y-2">
              <Field label={tr("Their address")} name="email" type="email" required hint={tr("The email they will sign in with.")} />
              <Select label={tr("They are a")} name="kind" options={[{ value: "supplier", label: tr("Supplier (sees their own orders)") }, { value: "contractor", label: tr("Contractor (sees tasks assigned to them)") }, { value: "auditor", label: tr("Auditor (runs inspections)") }]} />
              <Select label={tr("Supplier (for suppliers)")} name="supplier_id" placeholder={tr("Choose a supplier")} options={d.suppliers.map((x) => ({ value: x.id, label: x.name }))} />
              {d.branches.length > 0 && <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Limit contractors and auditors to these branches")} <span className="font-normal text-muted">{tr("(none ticked means all)")}</span></legend>
                <div className="grid gap-0.5 sm:grid-cols-2">{d.branches.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="branch_ids" value={b.id} className="h-2 w-2" />{b.name}</label>)}</div></fieldset>}
              <SubmitButton pending={tr("Sending…")}>{tr("Send portal invitation")}</SubmitButton>
            </form>
          </FormCard>
        )}
        {canInvite && !ctx.company.isSample && <Panel title={tr("Code for staff")}>
          <p className="text-sm text-muted">{tr("Put it on the staff notice board instead of inviting people one at a time. Whoever enters it can only ask to join: nobody gets in until you say so.")}</p>
          {d.code && <p className="my-1.5 select-all font-mono text-xl font-semibold tracking-wider">{d.code.match(/.{4}/g)!.join("-")}</p>}
          <form className="mt-1.5 flex flex-wrap gap-1"><SubmitButton formAction={newJoinCode} variant="secondary" pending="…">{d.code ? tr("Replace the code") : tr("Create a code")}</SubmitButton>{d.code && <SubmitButton formAction={stopJoinCode} variant="danger" pending="…">{tr("Stop using it")}</SubmitButton>}</form>
          {d.code && <p className="mt-1 text-xs text-muted">{tr("They sign up, choose “Join a company”, and type it in.")}</p>}</Panel>}
        <Panel title={tr("Pending invitations")}>
          {d.invites.length === 0 ? <p className="text-sm text-muted">{tr("No pending invitations.")}</p> : (
            <ul className="divide-y divide-line">{d.invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-1 py-1 text-sm"><span>{i.email}<span className="block text-xs text-muted">{tr("{0} · expires {1}", tr(i.role), fmtDate(i.expires_at, ctx.company.timezone))}</span></span>
                {canInvite && <form action={revokeInvitation}><input type="hidden" name="id" value={i.id} /><SubmitButton variant="secondary" pending="…">{tr("Withdraw")}</SubmitButton></form>}</li>))}</ul>
          )}
        </Panel>
      </div>
    </>
  );
}
