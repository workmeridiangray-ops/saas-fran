import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { createAddon, createCoupon, toggleAddon, toggleCoupon } from "./actions";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate } from "@/lib/format";

export const generateMetadata = pageTitle("Add-ons & codes");

export default async function Offers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const staff = await requireStaff(["super_admin", "billing"]), { ok, err } = await searchParams, top = staff.role === "super_admin";
  const d = await asService(async (db) => ({
    addons: await db.q<{ id: string; name: string; monthly_price_minor: string; currency: string; extra_branches: number; extra_users: number; extra_storage_mb: number; on_sale: boolean; used: string }>("select a.*, (select coalesce(sum(qty),0) from company_addons c where c.addon_id = a.id and (c.ends_at is null or c.ends_at > now())) used from addons a order by on_sale desc, name"),
    coupons: await db.q<{ id: string; code: string; percent: number | null; amount_minor: string | null; months: number | null; valid_until: string | null; max_uses: number | null; active: boolean; used: string }>("select k.*, (select count(*) from coupon_uses u where u.coupon_id = k.id) used from coupons k order by active desc, created_at desc limit 200") }));
  const adds = (a: (typeof d.addons)[number]) => [a.extra_branches && tr("{0} branches", a.extra_branches), a.extra_users && tr("{0} users", a.extra_users), a.extra_storage_mb && tr("{0} MB storage", a.extra_storage_mb)].filter(Boolean).join(", ");
  return (
    <>
      <PageHeader title={tr("Add-ons & codes")} description={tr("Extras a company can buy on top of its plan, and discount codes.")} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 xl:grid-cols-[2fr_1fr]">
        <div>{d.addons.length === 0 ? <StateMessage title={tr("No add-ons yet")}>{tr("Sell more branches, users or storage without a bigger plan.")}</StateMessage> : <TableWrap label={tr("Add-ons")}><thead><tr><Th>{tr("Add-on")}</Th><Th>{tr("Adds")}</Th><Th num>{tr("Price / month")}</Th><Th num>{tr("In use")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Action")}</span></Th></tr></thead>
          <tbody>{d.addons.map((a) => <tr key={a.id}><Td className="font-medium">{a.name}</Td><Td>{adds(a)}</Td><Td num>{formatMinor(Number(a.monthly_price_minor), a.currency)}</Td><Td num>{a.used}</Td><Td><Status tone={a.on_sale ? "ok" : "neutral"}>{a.on_sale ? tr("On sale") : tr("Withdrawn")}</Status></Td><Td>{top && <form action={toggleAddon}><input type="hidden" name="id" value={a.id} /><SubmitButton variant="secondary" aria-label={a.on_sale ? tr("Withdraw {0}", a.name) : tr("Sell {0} again", a.name)}>{a.on_sale ? tr("Withdraw") : tr("Sell again")}</SubmitButton></form>}</Td></tr>)}</tbody></TableWrap>}</div>
        {top && <FormCard title={tr("New add-on")}><form action={createAddon} className="space-y-2"><Field label={tr("Name")} name="name" required maxLength={80} hint={tr("Customers see it, for example “10 more users”.")} /><Field label={tr("Price per month (USD)")} name="price" inputMode="decimal" required /><div className="grid grid-cols-3 gap-2"><Field label={tr("Branches")} name="branches" type="number" min={0} /><Field label={tr("Users")} name="users" type="number" min={0} /><Field label={tr("Storage MB")} name="storage" type="number" min={0} /></div><p className="text-xs text-muted">{tr("The price can't change later. Withdraw it and make a new one.")}</p><SubmitButton>{tr("Put on sale")}</SubmitButton></form></FormCard>}
        <div>{d.coupons.length === 0 ? <StateMessage title={tr("No discount codes yet")}>{tr("A company enters the code under Plan & billing.")}</StateMessage> : <TableWrap label={tr("Discount codes")}><thead><tr><Th>{tr("Code")}</Th><Th>{tr("Discount")}</Th><Th>{tr("Lasts")}</Th><Th>{tr("Valid until")}</Th><Th num>{tr("Used")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Action")}</span></Th></tr></thead>
          <tbody>{d.coupons.map((c) => <tr key={c.id}><Td className="font-medium">{c.code}</Td><Td>{c.percent ? `${c.percent}%` : formatMinor(Number(c.amount_minor), "USD")}</Td><Td>{c.months === null ? tr("Always") : c.months === 1 ? tr("1 month") : tr("{0} months", c.months)}</Td><Td>{c.valid_until ? fmtDate(c.valid_until) : tr("No end")}</Td><Td num>{c.max_uses ? tr("{0} of {1}", c.used, c.max_uses) : c.used}</Td><Td><Status tone={c.active ? "ok" : "neutral"}>{c.active ? tr("Active") : tr("Stopped")}</Status></Td><Td><form action={toggleCoupon}><input type="hidden" name="id" value={c.id} /><SubmitButton variant="secondary" aria-label={c.active ? tr("Stop {0}", c.code) : tr("Restart {0}", c.code)}>{c.active ? tr("Stop") : tr("Restart")}</SubmitButton></form></Td></tr>)}</tbody></TableWrap>}</div>
        <FormCard title={tr("New discount code")}><form action={createCoupon} className="space-y-2"><Field label={tr("Code")} name="code" required maxLength={30} /><div className="grid grid-cols-2 gap-2"><Field label={tr("Percent off")} name="percent" type="number" min={1} max={100} /><Field label={tr("Or amount off (USD)")} name="amount" inputMode="decimal" /><Field label={tr("For how many months")} name="months" type="number" min={1} max={36} hint={tr("Blank = always")} /><Field label={tr("How many companies")} name="max_uses" type="number" min={1} hint={tr("Blank = unlimited")} /></div><Field label={tr("Last day to enter it")} name="until" type="date" /><SubmitButton>{tr("Create code")}</SubmitButton></form></FormCard>
      </div>
    </>
  );
}
