import type { Db } from "@/lib/db";
import type { Tone } from "@/components/ui";

export type Impact = "planned" | "slow" | "down";
export const IMPACT: Record<Impact, string> = { planned: "Planned work", slow: "Slow or partly working", down: "Not working" };
export const IMPACT_TONE: Record<Impact, Tone> = { planned: "info", slow: "warn", down: "danger" };
export interface Notice { id: string; title: string; impact: Impact; starts_at: string; resolved_at: string | null; updates: { body: string; created_at: string }[] }
export const loadNotices = (db: Db, days: number) => db.q<Notice>(`select n.id, n.title, n.impact, n.starts_at, n.resolved_at, coalesce((select json_agg(json_build_object('body', u.body, 'created_at', u.created_at) order by u.created_at desc) from service_notice_updates u where u.notice_id = n.id), '[]') updates
  from service_notices n where n.resolved_at is null or n.resolved_at > now() - make_interval(days => $1) order by n.starts_at desc limit 100`, [days]);
