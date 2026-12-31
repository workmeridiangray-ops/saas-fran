import { NextResponse } from "next/server";
import { asUser, friendly } from "@/lib/db";
import { UserError } from "@/lib/flash";
import { deviceCtx } from "@/lib/offline/api";
import { completeAs } from "@/lib/inspections-complete";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The signed-in person's own upcoming inspections, for saving on their device. */
export async function GET(req: Request) {
  const ctx = await deviceCtx(req); if (ctx instanceof NextResponse) return ctx;
  const list = await asUser(ctx.user.id, (db) => db.q("select i.id, b.name branch, t.name template, to_char(i.scheduled_for, 'YYYY-MM-DD') scheduled_for, t.items from inspections i join branches b on b.id = i.branch_id join inspection_templates t on t.id = i.template_id where i.company_id = $1 and i.inspector_id = $2 and i.status = 'scheduled' order by i.scheduled_for limit 200", [ctx.companyId, ctx.user.id]));
  return NextResponse.json({ user: ctx.user.id, company: { id: ctx.companyId, name: ctx.company.name }, inspections: list });
}
/** One finished inspection from a device. Sending it again gives the same answer; if someone else finished it first, theirs stands. */
export async function POST(req: Request) {
  const ctx = await deviceCtx(req); if (ctx instanceof NextResponse) return ctx;
  const b = (await req.json().catch(() => null)) as { id?: string; company?: string; clientKey?: string; performedAt?: string; answers?: object; comments?: object } | null;
  const at = new Date(b?.performedAt ?? "");
  if (!b || !UUID.test(b.id ?? "") || !UUID.test(b.clientKey ?? "") || Number.isNaN(at.getTime()) || typeof b.answers !== "object" || !b.answers) return NextResponse.json({ error: "That inspection can't be read." }, { status: 422 });
  if (b.company !== ctx.companyId) return NextResponse.json({ error: "This inspection belongs to another company. Switch to it, then sync." }, { status: 412 });
  try {
    const r = await asUser(ctx.user.id, (db) => completeAs(db, { userId: ctx.user.id, companyId: ctx.companyId, mayApprove: ctx.has("approve", "inspections") }, b.id!, { answers: b.answers as Record<string, unknown>, comments: (b.comments ?? {}) as Record<string, unknown> },
      { clientKey: b.clientKey!, performedAt: at > new Date() ? new Date() : at }));       // a device clock running fast can't date work in the future
    return NextResponse.json(r, { status: r.kind === "conflict" ? 409 : 200 });
  } catch (e) { return NextResponse.json({ error: e instanceof UserError ? e.message : friendly(e) }, { status: 422 }); }
}
