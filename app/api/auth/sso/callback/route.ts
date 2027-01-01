import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { link } from "@/lib/mail";
import { friendly } from "@/lib/db";
import { finishLogin, finishSaml, SsoError } from "@/lib/auth/sso";
import { createSession, setWorkspace } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** The identity provider (or, for SAML, our own /api/auth/saml/acs) sends the browser back here. The cookie ties the answer to the browser that asked. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, jar = await cookies(), state = q.get("state") ?? "";
  const mine = jar.get("nm_sso")?.value; jar.delete("nm_sso");
  const back = (msg: string) => NextResponse.redirect(link(`/sso?err=${encodeURIComponent(msg)}`), 303);
  if (!state || !mine || mine !== state) return back("That sign-in didn't start in this browser. Start again.");
  const ticket = q.get("ticket");
  if (!ticket && (q.get("error") || !q.get("code"))) return back("Your identity provider didn't sign you in. Try again, or ask your administrator.");
  try {
    const r = ticket ? await finishSaml(state, ticket) : await finishLogin(state, q.get("code")!);
    await createSession(r.userId, r.needs2fa); if (r.companyId) await setWorkspace(r.companyId);
    return NextResponse.redirect(link(r.needs2fa ? `/2fa?next=${encodeURIComponent(r.next)}` : r.next), 303);
  } catch (e) {
    if (e instanceof SsoError) return back(e.message);
    if ((e as { code?: string }).code === "P0001") return back(friendly(e));    // for example, the plan's user limit
    console.error("[sso]", (e as Error).message); return back("We couldn't confirm that sign-in with your identity provider. Try again, or ask your administrator to check the connection.");
  }
}
