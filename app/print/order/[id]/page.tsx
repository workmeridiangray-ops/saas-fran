import { loadLocale, pageTitle, tr } from "@/lib/t";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate } from "@/lib/format";
import { TableWrap, Td, Th } from "@/components/ui";
import { Line, Sheet } from "../../Sheet";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("Purchase order");

export default async function PrintOrder({ params }: { params: Promise<{ id: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "purchasing", { module: "purchasing", what: tr("purchasing") }); if (denied) return denied;
  const { id } = await params; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const o = await db.one<{ number: string; total_minor: string; created_at: string; expected_on: string | null; branch: string; address: string | null; supplier: string; email: string | null }>("select o.number, o.total_minor, o.created_at, o.expected_on::text, b.name branch, b.address->>'line1' address, s.name supplier, s.contact_email email from purchase_orders o join branches b on b.id = o.branch_id join suppliers s on s.id = o.supplier_id where o.id = $1 and o.company_id = $2", [id, ctx.companyId]);
    return o ? { o, lines: await db.q<{ sku: string; name: string; unit: string; qty: string; price: string }>("select i.sku, i.name, i.unit, l.qty_ordered qty, l.unit_price_minor price from po_lines l join catalog_items i on i.id = l.item_id where l.po_id = $1 order by i.name", [id]) } : null; });
  if (!d) notFound(); const { o } = d, m = (n: string | number) => formatMinor(Number(n), ctx.company.currency), net = d.lines.reduce((n, l) => n + Math.round(Number(l.qty) * Number(l.price)), 0), tax = Number(o.total_minor) - net;
  return (
    <Sheet back={`/purchasing/orders/${id}`} logo={ctx.branding.logo ? `/api/logo/${ctx.companyId}?v=${ctx.branding.logo}` : null} from={<p className="font-semibold">{ctx.company.name}</p>} title={tr("Purchase order")} number={o.number} to={<p className="font-medium">{o.supplier}{o.email && <span className="block font-normal">{o.email}</span>}</p>}
      facts={[[tr("Ordered"), fmtDate(o.created_at, ctx.company.timezone)], ...(o.expected_on ? [[tr("Delivery expected"), fmtDate(o.expected_on)] as [string, string]] : []), [tr("Deliver to"), <>{o.branch}{o.address && <span className="block">{o.address}</span>}</>]]}>
      <TableWrap label={tr("Order lines")}><thead><tr><Th>{tr("Code")}</Th><Th>{tr("Item")}</Th><Th num>{tr("Quantity")}</Th><Th num>{tr("Unit price")}</Th><Th num>{tr("Amount")}</Th></tr></thead><tbody>{d.lines.map((l) => <tr key={l.sku}><Td>{l.sku}</Td><Td>{l.name}</Td><Td num>{Number(l.qty)} {l.unit}</Td><Td num>{m(l.price)}</Td><Td num>{m(Math.round(Number(l.qty) * Number(l.price)))}</Td></tr>)}</tbody></TableWrap>
      <dl className="ml-auto mt-2 max-w-[20rem]">{tax !== 0 && <><Line label={tr("Before tax")} value={m(net)} /><Line label={tr("Tax")} value={m(tax)} /></>}<Line strong label={tr("Total")} value={m(o.total_minor)} /></dl>
    </Sheet>
  );
}
