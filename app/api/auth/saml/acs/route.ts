import { NextResponse } from "next/server";
import { SamlStatusError } from "@node-saml/node-saml";
import { env } from "@/lib/env";
import { link } from "@/lib/mail";
import { beginFromTile, receiveSaml, SsoError } from "@/lib/auth/sso";

export const dynamic = "force-dynamic";
const MAX = 400_000;

/** Where a SAML provider has the browser post its answer. It signs nobody in by itself: see receiveSaml. */
export async function POST(req: Request) {
  const back = (msg: string) => NextResponse.redirect(link(`/sso?err=${encodeURIComponent(msg)}`), 303);
  if (!(req.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded") || Number(req.headers.get("content-length") ?? MAX + 1) > MAX) return back("Your identity provider sent an answer we can't read.");
  const form = new URLSearchParams(await req.text()), answer = form.get("SAMLResponse") ?? "", state = form.get("RelayState") ?? "";
  if (!answer || answer.length > MAX) return back("Your identity provider sent an answer we can't read.");
  try {
    const tile = await beginFromTile(answer).catch(() => null);
    if (tile) { const r = NextResponse.redirect(tile.url, 303); r.cookies.set("nm_sso", tile.state, { httpOnly: true, sameSite: "lax", secure: env().PROD, path: "/", maxAge: 600 }); return r; }
    const ticket = await receiveSaml(state, answer);
    return NextResponse.redirect(link(`/api/auth/sso/callback?state=${encodeURIComponent(state)}&ticket=${encodeURIComponent(ticket)}`), 303);
  } catch (e) {
    if (e instanceof SsoError) return back(e.message);
    if (e instanceof SamlStatusError) return back("Your identity provider didn't sign you in. Try again, or ask your administrator.");
    console.error("[saml]", (e as Error).message); return back("We couldn't confirm that sign-in with your identity provider. Try again, or ask your administrator to check the connection.");
  }
}
