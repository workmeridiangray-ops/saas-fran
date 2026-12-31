import { NextResponse } from "next/server";
import { asService } from "@/lib/db";
import { authenticate } from "@/lib/integrations/api";

export const dynamic = "force-dynamic";
const pct = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 100 ? Math.round(v) : null);
/** POST { branch: "<code>", name, status: ok|warning|down, message?, toner?, paper?, pages? }. Updates a printer already added in the app. */
export async function POST(req: Request) {
  const a = await authenticate(req, "write:devices"); if (!("companyId" in a)) return a;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null, bad = (m: string, s = 422) => NextResponse.json({ error: m }, { status: s });
  if (!b || typeof b.branch !== "string" || typeof b.name !== "string") return bad("Send the branch code and the printer's name."); if (!["ok", "warning", "down"].includes(String(b.status))) return bad("status must be ok, warning or down.");
  const n = await asService((db) => db.q("update printers p set status = $4, message = $5, toner_pct = coalesce($6, toner_pct), paper_pct = coalesce($7, paper_pct), pages = coalesce($8, pages), last_seen_at = now() from branches x where x.id = p.branch_id and p.company_id = $1 and x.code = upper($2) and lower(p.name) = lower($3) returning p.id",
    [a.companyId, b.branch, b.name, b.status, String(b.message ?? "").slice(0, 300), pct(b.toner), pct(b.paper), Number.isSafeInteger(b.pages) && (b.pages as number) >= 0 ? b.pages : null]));
  return n.length ? NextResponse.json({ ok: true }) : bad("No printer with that name at that branch. Add it in the app first.", 404);
}
