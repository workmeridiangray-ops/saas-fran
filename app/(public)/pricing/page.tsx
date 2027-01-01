import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { ButtonLink, StateMessage, TableWrap, Td, Th } from "@/components/ui";
import { dateLocale, titleCase } from "@/lib/format";
import { formatMinor } from "@/lib/rules/money";

export const generateMetadata = pageTitle("Pricing");
interface Plan { id: string; name: string; price: string; currency: string; max_branches: number | null; max_users: number | null; storage_mb: number | null; modules: string[] }

/** Reads the plans on sale, so this page can't disagree with what people are charged. */
export default async function Pricing() {
  await loadLocale();
  const plans = await asService((db) => db.q<Plan>(`select p.id, p.name, v.monthly_price_minor price, v.currency, v.max_branches, v.max_users, v.storage_mb, v.modules from plans p
    join lateral (select * from plan_versions where plan_id = p.id order by version desc limit 1) v on true where p.is_public order by v.monthly_price_minor`));
  const all = [...new Set(plans.flatMap((p) => p.modules))], lim = (n: number | null) => (n === null ? tr("Unlimited") : n.toLocaleString(dateLocale()));
  return (
    <>
      <div className="mb-3 max-w-prose"><h1 className="text-2xl font-semibold">{tr("Pricing")}</h1><p className="mt-1 text-base text-muted">{tr("One price per company each month. Every trial starts on Growth for 14 days, and you can change plan at any time.")}</p></div>
      {plans.length === 0 ? <StateMessage title={tr("No plans are on sale right now")}>{tr("Please come back later.")}</StateMessage> : <>
        <TableWrap label={tr("Plans compared")}><thead><tr><Th>{tr("What you get")}</Th>{plans.map((p) => <Th key={p.id}>{p.name}</Th>)}</tr></thead>
          <tbody>
            <tr><Td>{tr("Price per month")}</Td>{plans.map((p) => <Td key={p.id}><span className="num text-lg font-semibold">{formatMinor(Number(p.price), p.currency, dateLocale())}</span></Td>)}</tr>
            <tr><Td>{tr("Branches")}</Td>{plans.map((p) => <Td key={p.id}>{lim(p.max_branches)}</Td>)}</tr>
            <tr><Td>{tr("Users")}</Td>{plans.map((p) => <Td key={p.id}>{lim(p.max_users)}</Td>)}</tr>
            <tr><Td>{tr("File storage")}</Td>{plans.map((p) => <Td key={p.id}>{p.storage_mb === null ? tr("Unlimited") : `${lim(Math.round(p.storage_mb / 1000))} GB`}</Td>)}</tr>
            {all.map((m) => <tr key={m}><Td>{tr(titleCase(m))}</Td>{plans.map((p) => <Td key={p.id}>{p.modules.includes(m) ? tr("Included") : <span className="text-muted">{tr("Not included")}</span>}</Td>)}</tr>)}
          </tbody></TableWrap>
        <div className="mt-3"><ButtonLink href="/signup" variant="primary">{tr("Start free trial")}</ButtonLink></div></>}
      <section className="mt-4 max-w-prose space-y-2"><h2 className="text-xl font-semibold">{tr("Good to know")}</h2><dl className="space-y-2 text-sm">{([
        [tr("What happens after the trial?"), tr("You get an invoice for the plan you're on. If it isn't paid, the workspace becomes read-only after a week. Your records stay.")],
        [tr("What if I move to a smaller plan?"), tr("You see exactly what would stop fitting before you confirm. Nothing is deleted.")],
        [tr("Can I cancel?"), tr("Yes, from Plan & billing. You can download your data first.")]] as const).map(([q, a]) => <div key={q}><dt className="font-semibold">{q}</dt><dd className="mt-0.5 text-muted">{a}</dd></div>)}</dl></section>
    </>
  );
}
