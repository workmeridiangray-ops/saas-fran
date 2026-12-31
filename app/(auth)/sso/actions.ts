"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { str } from "@/lib/flash";
import { env } from "@/lib/env";
import { beginLogin, SsoError } from "@/lib/auth/sso";

export async function startSso(f: FormData) {
  const email = str(f, "email").toLowerCase(), n = str(f, "next"), next = n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/";
  let to: string | null = null, err = "Your company hasn't set up single sign-on for that address. Sign in with your password instead.";
  try { const b = await beginLogin(email, next); if (b) { to = b.url; (await cookies()).set("nm_sso", b.state, { httpOnly: true, sameSite: "lax", secure: env().PROD, path: "/", maxAge: 600 }); } }
  catch (e) { console.error("[sso] start", (e as Error).message); err = e instanceof SsoError ? e.message : "Your identity provider isn't answering. Try again in a minute."; }
  redirect(to ?? `/sso?next=${encodeURIComponent(next)}&err=${encodeURIComponent(err)}`);
}
