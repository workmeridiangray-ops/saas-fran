"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { asUser } from "@/lib/db";
import { currentSession } from "@/lib/auth/session";
import { isLocale } from "@/lib/i18n";

export async function setLanguage(locale: string, f: FormData) {
  if (!isLocale(locale)) redirect("/");
  (await cookies()).set("nm_lang", locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  const s = await currentSession(); if (s && !s.pending2fa) await asUser(s.id, (db) => db.q("update profiles set locale = $2 where id = $1", [s.id, locale]));   // so emails, and other devices, use it too
  const next = String(f.get("next") ?? "/"); redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}
