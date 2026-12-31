import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth/session";
import { requireCtx, type Ctx } from "@/lib/ctx";
import { env } from "@/lib/env";

/** Signed-in access for the offline app's fetches. Answers with a status the device can act on instead of a redirect to a page. */
export async function deviceCtx(req: Request): Promise<Ctx | NextResponse> {
  const site = req.headers.get("sec-fetch-site"), origin = req.headers.get("origin");
  if (site ? site !== "same-origin" : origin && origin !== new URL(env().APP_URL).origin) return NextResponse.json({ error: "Wrong site." }, { status: 403 });
  const s = await currentSession(); if (!s || s.pending2fa) return NextResponse.json({ error: "Sign in to sync." }, { status: 401 });
  let ctx: Ctx; try { ctx = await requireCtx(); } catch { return NextResponse.json({ error: "Choose a company first." }, { status: 401 }); }
  if (!ctx.modules.includes("inspections") || !ctx.has("view", "inspections")) return NextResponse.json({ error: "You don't have access to inspections." }, { status: 403 });
  return ctx;
}
