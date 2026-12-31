/** Campaign steps and phases. Pure; the database repeats the rules that matter. */
export interface Step { id: string; text: string; proof: boolean }
/** One step per line; end a line with "| proof" when the branch must attach a photo or file. Ids stay stable by position. */
export function parseSteps(text: string): { steps: Step[]; error?: string } {
  const steps = text.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => { const m = /^(.*?)\s*\|\s*proof\s*$/i.exec(l); return { id: `s${i + 1}`, text: (m ? m[1]! : l).trim(), proof: !!m }; });
  if (steps.length > 30) return { steps: [], error: "Thirty steps at most." }; if (steps.some((s) => s.text.length < 2 || s.text.length > 200)) return { steps: [], error: "Each step needs between 2 and 200 characters." };
  return { steps };
}
export const stepsText = (s: Step[]) => s.map((x) => x.text + (x.proof ? " | proof" : "")).join("\n");
/** What a campaign is doing today: the stored status plus its dates (YYYY-MM-DD). */
export function phase(c: { status: string; starts_on: string; ends_on: string }, today: string): "Draft" | "In review" | "Upcoming" | "Running" | "Ended" | "Closed" {
  if (c.status === "draft") return "Draft"; if (c.status === "in_review") return "In review"; if (c.status === "closed") return "Closed";
  return today < c.starts_on ? "Upcoming" : today > c.ends_on ? "Ended" : "Running";
}
/** Where a campaign sits in a month, as 1-based day columns, or null when it doesn't touch it. */
export function span(c: { starts_on: string; ends_on: string }, month: string, days: number): { from: number; to: number } | null {
  const first = `${month}-01`, last = `${month}-${String(days).padStart(2, "0")}`; if (c.ends_on < first || c.starts_on > last) return null;
  return { from: c.starts_on < first ? 1 : Number(c.starts_on.slice(8)), to: c.ends_on > last ? days : Number(c.ends_on.slice(8)) };
}
