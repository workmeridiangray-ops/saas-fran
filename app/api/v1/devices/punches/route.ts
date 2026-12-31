import { NextResponse } from "next/server";
import { asService } from "@/lib/db";
import { authenticate } from "@/lib/integrations/api";
import { readPunches } from "@/lib/rules/time";

export const dynamic = "force-dynamic";
/** POST { punches: [{ id, branch: "<code>", staff: "<staff number>", at: "<ISO time with zone>", direction?: in|out|toggle }] }. Safe to resend: each id counts once. */
export async function POST(req: Request) {
  const a = await authenticate(req, "write:devices"); if (!("companyId" in a)) return a;
  const { punches, error } = readPunches(await req.json().catch(() => null)); if (error) return NextResponse.json({ error }, { status: 422 });
  const results = await asService(async (db) => { const out = []; for (const p of punches) { const r = (await db.one<{ result: string; problem: string | null }>("select * from app.device_punch($1,$2,$3,$4,$5,$6)", [a.companyId, p.branch, p.staff, p.at, p.direction, p.id]))!; out.push({ id: p.id, result: r.result, ...(r.problem ? { problem: r.problem } : {}) }); } return out; });
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
