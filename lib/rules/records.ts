/** Company-defined record types: names, statuses and the allowed moves between them. Pure; the database repeats the checks. */
import type { Block } from "./layout";
export type Flow = "free" | "sequential";
export interface RecordType { id: string; slug: string; singular: string; plural: string; statuses: string[]; flow: Flow; archived: boolean; approve_statuses?: string[]; layout?: Block[] | null }

export function slugFromName(name: string): string {
  const k = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  return /^[a-z]/.test(k) ? k : `r-${k}`.slice(0, 30);
}
/** Statuses from "Open, Checked, Done" or one per line: trimmed, de-duplicated (case-insensitive), 2 to 12. */
export function parseStatuses(text: string): { statuses: string[]; error?: string } {
  const seen = new Set<string>(); const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) { const s = raw.trim(); if (!s) continue; if (s.length > 30) return { statuses: [], error: `"${s.slice(0, 20)}…" is too long (30 characters at most).` }; if (seen.has(s.toLowerCase())) continue; seen.add(s.toLowerCase()); out.push(s); }
  if (out.length < 2) return { statuses: out, error: "Give at least two statuses, for example Open, Done." };
  if (out.length > 12) return { statuses: out, error: "Twelve statuses at most." };
  return { statuses: out };
}
/** Where a record can go next from its current status. */
export function nextStatuses(flow: Flow, statuses: string[], current: string): string[] {
  const i = statuses.indexOf(current); if (i < 0) return [];
  if (flow === "free") return statuses.filter((s) => s !== current);
  return [statuses[i + 1], statuses[i - 1]].filter((s): s is string => !!s);
}
export const canMove = (flow: Flow, statuses: string[], from: string, to: string) => nextStatuses(flow, statuses, from).includes(to);
