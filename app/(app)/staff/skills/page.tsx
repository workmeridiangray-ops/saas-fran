import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions } from "@/lib/data/pickers";
import { Button, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { Select } from "@/components/ui/fields";
import { fmtDate, todayIn } from "@/lib/format";
import { LEVEL } from "../levels";

export const generateMetadata = pageTitle("Skills");

/** Who can do what, so a gap shows before the day it matters. */
export default async function Skills({ searchParams }: { searchParams: Promise<{ skill?: string; branch?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "people", { module: "people", what: tr("staff records") }); if (denied) return denied;
  const { skill = "", branch = "" } = await searchParams, today = todayIn(ctx.company.timezone), at = /^[0-9a-f-]{36}$/i.test(branch) ? branch : "";
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId),
    rows: await db.q<{ user_id: string; name: string; branches: string | null; skill: string; level: string; checked_on: string; expires_on: string | null }>(`select k.user_id, s.name, s.branches, k.skill, k.level, k.checked_on::text, k.expires_on::text from staff_skills k join public.staff_directory($1) s on s.user_id = k.user_id join memberships m on m.company_id = k.company_id and m.user_id = k.user_id
      where k.company_id = $1 and s.status = 'active' and ($2 = '' or cardinality(m.branch_ids) = 0 or $2::text = any (m.branch_ids::text[])) order by lower(k.skill), s.name limit 5000`, [ctx.companyId, at]) }));
  const groups = new Map<string, typeof d.rows>(); for (const r of d.rows) { const k = r.skill.toLowerCase(); groups.set(k, [...(groups.get(k) ?? []), r]); }
  const open = groups.get(skill.toLowerCase()), ok = (r: (typeof d.rows)[number]) => r.level !== "learning" && (!r.expires_on || r.expires_on >= today), soon = (r: (typeof d.rows)[number]) => r.expires_on !== null && r.expires_on < new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10), link = (s: string) => `/staff/skills?${new URLSearchParams({ ...(s && { skill: s }), ...(at && { branch: at }) })}`;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/staff" className="text-brand underline">{tr("Staff records")}</Link> / {open ? <><Link href={link("")} className="text-brand underline">{tr("Skills")}</Link> / {open[0]!.skill}</> : tr("Skills")}</nav>
      <PageHeader title={open ? open[0]!.skill : tr("Skills")} description={open ? undefined : tr("Who can do what. Skills are added on each person's record by the manager who checked them.")} />
      {d.branches.length > 1 && <form role="search" aria-label={tr("Filter skills")} className="mb-2 flex flex-wrap items-end gap-1">{open && <input type="hidden" name="skill" value={skill} />}<Select label={tr("Branch")} name="branch" defaultValue={at} placeholder={tr("All branches")} options={d.branches.map((b) => ({ value: b.id, label: b.name }))} /><Button type="submit">{tr("Apply")}</Button></form>}
      {d.rows.length === 0 ? <StateMessage title={tr("No skills recorded")}>{tr("Open someone's staff record to add what they can do and until when.")}</StateMessage> : open ? (
        <TableWrap label={open[0]!.skill}><thead><tr><Th>{tr("Person")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Level")}</Th><Th>{tr("Checked")}</Th><Th>{tr("Valid until")}</Th></tr></thead><tbody>{open.map((r) => <tr key={r.user_id}><Td><Link className="font-medium text-brand" href={`/staff/${r.user_id}`}>{r.name}</Link></Td><Td>{r.branches ?? tr("Whole company")}</Td><Td>{LEVEL()[r.level]}</Td><Td>{fmtDate(r.checked_on)}</Td><Td>{r.expires_on ? <>{fmtDate(r.expires_on)} {r.expires_on < today ? <Status tone="danger">{tr("Check again")}</Status> : soon(r) && <Status tone="warn">{tr("Soon")}</Status>}</> : tr("No end date")}</Td></tr>)}</tbody></TableWrap>
      ) : (
        <TableWrap label={tr("Skills")}><thead><tr><Th>{tr("Skill")}</Th><Th num>{tr("Can do it now")}</Th><Th num>{tr("Can teach it")}</Th><Th num>{tr("Learning")}</Th><Th num>{tr("Check within 30 days")}</Th></tr></thead><tbody>{[...groups.values()].map((g) => { const n = g.filter(ok).length; return <tr key={g[0]!.skill}><Td><Link className="font-medium text-brand" href={link(g[0]!.skill)}>{g[0]!.skill}</Link></Td><Td num>{n}{n === 1 && <span className="block text-xs text-warn">{tr("Only one person")}</span>}{n === 0 && <span className="block text-xs text-danger">{tr("Nobody")}</span>}</Td><Td num>{g.filter((r) => ok(r) && r.level === "teaches").length}</Td><Td num>{g.filter((r) => r.level === "learning").length}</Td><Td num>{g.filter(soon).length}</Td></tr>; })}</tbody></TableWrap>)}
    </>
  );
}
