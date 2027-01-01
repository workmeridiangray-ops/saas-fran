import { currentLocale } from "@/lib/locale";

/** Dates are written the reader's way: 31 Dec 2026, or 31 dic 2026. */
export const dateLocale = () => (currentLocale() === "es" ? "es" : "en-GB");
export const fmtDate = (v: string | Date | null | undefined, tz?: string) =>
  v ? new Date(v).toLocaleDateString(dateLocale(), { dateStyle: "medium", ...(tz ? { timeZone: tz } : {}) }) : "—";
export const fmtDateTime = (v: string | Date | null | undefined, tz?: string) =>
  v ? new Date(v).toLocaleString(dateLocale(), { dateStyle: "medium", timeStyle: "short", ...(tz ? { timeZone: tz } : {}) }) : "—";
export const titleCase = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
/** <input type="datetime-local"> value interpreted in a given zone -> ISO instant. */
export function zonedToIso(local: string, tz: string): string {
  const [d, t = "00:00"] = local.split("T"); const [y, mo, da] = d!.split("-").map(Number); const [h, mi] = t.split(":").map(Number);
  const guess = Date.UTC(y!, mo! - 1, da!, h!, mi!);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const g = (k: string) => Number(parts.find((p) => p.type === k)!.value);
  const asLocal = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(guess - (asLocal - guess)).toISOString();
}
/** Today's date (YYYY-MM-DD) where the company is, which near midnight is not the server's date. */
export const todayIn = (timeZone: string, now = new Date()) => now.toLocaleDateString("en-CA", { timeZone });
/** The short name of a weekday, 1 (Monday) to 7 (Sunday). */
export const weekday = (n: number) => new Date(Date.UTC(2024, 0, n)).toLocaleDateString(dateLocale(), { weekday: "short", timeZone: "UTC" });
