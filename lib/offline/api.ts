import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth/session";
import { requireCtx, type Ctx } from "@/lib/ctx";
import { env } from "@/lib/env";
import { getLocale, trMessage } from "@/lib/t";

/** A refusal the device shows as it is, in the person's language. */
export const refuse = async (error: string, status: number) => NextResponse.json({ error: trMessage(error, await getLocale()) }, { status });

/** Signed-in access for the offline app's fetches. Answers with a status the device can act on instead of a redirect to a page. */
export async function deviceCtx(req: Request): Promise<Ctx | NextResponse> {
  const site = req.headers.get("sec-fetch-site"), origin = req.headers.get("origin");
  if (site ? site !== "same-origin" : origin && origin !== new URL(env().APP_URL).origin) return refuse("Wrong site.", 403);
  const s = await currentSession(); if (!s || s.pending2fa) return refuse("Sign in to sync.", 401);
  let ctx: Ctx; try { ctx = await requireCtx(); } catch { return refuse("Choose a company first.", 401); }
  if (!ctx.modules.includes("inspections") || !ctx.has("view", "inspections")) return refuse("You don't have access to inspections.", 403);
  return ctx;
}
