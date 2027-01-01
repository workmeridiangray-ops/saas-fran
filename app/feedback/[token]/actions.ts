"use server";
import { redirect } from "next/navigation";
import { asService } from "@/lib/db";
import { readAnswers, type Question } from "@/lib/rules/survey";

/** Public: no account. Defended by an unguessable link, a honeypot, length limits and a limit for each branch. */
export async function sendFeedback(f: FormData) {
  const token = String(f.get("token") ?? "").slice(0, 64), base = `/feedback/${encodeURIComponent(token)}`, get = (k: string) => String(f.get(k) ?? ""), no = (m: string) => redirect(`${base}?err=${encodeURIComponent(m)}`);
  if (get("website") !== "") redirect(`${base}?sent=1`);      // honeypot: look successful to bots
  const score = Number(get("score")); if (!Number.isInteger(score) || score < 1 || score > 5) no("Choose a score from 1 to 5.");
  const result = await asService(async (db) => {
    const s = await db.one<{ questions: Question[] }>("select questions from app.feedback_page($1)", [token]); if (!s) return "closed";
    return (await db.one<{ r: string }>("select app.submit_feedback($1,$2,$3,$4,$5) r", [token, score, JSON.stringify(readAnswers(s.questions, get)), get("comment").trim().slice(0, 2000), get("contact").trim().slice(0, 200)]))!.r;
  });
  if (result === "limit") no("Many people are answering right now. Try again in a few minutes."); if (result === "closed") redirect(base);
  redirect(`${base}?sent=1`);
}
