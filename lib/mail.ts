import nodemailer from "nodemailer";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { getLocale, trIn } from "@/lib/t";

type Tr = (text: string, ...args: unknown[]) => string;
/** The language someone chose; for people who never chose (or have no account yet), the language of whoever is asking. */
const localeOf = async (to: string) => (await asService((db) => db.one<{ locale: "en" | "es" | null }>("select locale from public.profiles where lower(email) = lower($1)", [to])))?.locale ?? (await getLocale());

type File = { filename: string; content: string };
const MAX_TRIES = 6;
const deliver = (to: string, subject: string, text: string, attachments: File[]) => nodemailer.createTransport(env().SMTP_URL!, { connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000 } as object).sendMail({ from: env().MAIL_FROM, to, subject, text, attachments });
const sent = (id: string) => asService((db) => db.q("update identity.outbox set sent_at = now(), problem = null, attachments = null where id = $1", [id]));
const notSent = (id: string, e: unknown) => asService((db) => db.q("update identity.outbox set problem = $2 where id = $1", [id, (e as Error).message.slice(0, 300)]));

/** Every message is recorded in identity.outbox; it is also sent when SMTP_URL is set (dev and tests read the outbox). One that fails is tried again by the every-minute job. */
export async function sendMail(to: string, write: (tr: Tr, date: (v: string) => string) => [subject: string, body: string], attachments: File[] = []): Promise<void> {
  const locale = await localeOf(to), [subject, body] = write((text, ...args) => trIn(locale, text, ...args), (v) => new Date(v).toLocaleDateString(locale === "es" ? "es" : "en-GB", { dateStyle: "medium" })), live = !!env().SMTP_URL;
  const id = await asService(async (db) => (await db.one<{ id: string }>("insert into identity.outbox(to_email, subject, body, attempts, tried_at, attachments) values ($1,$2,$3,$4,case when $4 > 0 then now() end,$5) returning id",
    [to, subject, body + attachments.map((a) => `\n\n[attachment ${a.filename}, ${a.content.length} bytes]`).join(""), live ? 1 : 0, live && attachments.length ? JSON.stringify(attachments) : null]))!.id);
  if (!live) return;
  try { await deliver(to, subject, body, attachments); await sent(id); } catch (e) { console.error("[mail] send failed; it will be tried again", e); await notSent(id, e); }
}
/** Tries failed messages again after 2, 4, 8… minutes, six times in all. A message from a day ago is left alone: its link may have run out. */
export async function retryMail(limit = 20): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 }; if (!env().SMTP_URL) return out;
  const due = await asService((db) => db.q<{ id: string; to_email: string; subject: string; body: string; attachments: File[] | null }>(
    `update identity.outbox set attempts = attempts + 1, tried_at = now() where id in (select id from identity.outbox where sent_at is null and attempts between 1 and $1 - 1 and created_at > now() - interval '1 day'
        and tried_at < now() - make_interval(mins => (2 ^ attempts)::int) order by id limit $2 for update skip locked) returning id, to_email, subject, body, attachments`, [MAX_TRIES, limit]));
  for (const m of due) {
    const text = (m.attachments ?? []).reduce((b, a) => b.replace(`\n\n[attachment ${a.filename}, ${a.content.length} bytes]`, ""), m.body);
    try { await deliver(m.to_email, m.subject, text, m.attachments ?? []); await sent(m.id); out.sent++; } catch (e) { await notSent(m.id, e); out.failed++; }
  }
  return out;
}
/** Sends one again now, because somebody asked. */
export async function sendAgain(id: string): Promise<boolean> {
  await asService((db) => db.q("update identity.outbox set attempts = 1, tried_at = now() - interval '1 hour', created_at = greatest(created_at, now() - interval '23 hours') where id = $1 and sent_at is null and attempts > 0", [id]));
  await retryMail(50); return !!(await asService((db) => db.one("select 1 from identity.outbox where id = $1 and sent_at is not null", [id])));
}
export const link = (path: string) => `${env().APP_URL}${path}`;
