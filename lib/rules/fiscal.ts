/** Reporting periods as whole months, in the company's own financial year. `to` is the first day after the period. */
export type PeriodKey = "month" | "last_month" | "quarter" | "year" | "last_year" | "12m";
export const PERIODS: Record<PeriodKey, string> = { month: "This month so far", last_month: "Last month", quarter: "Last three full months", year: "This financial year so far", last_year: "Last financial year", "12m": "Last twelve full months" };
export const isPeriod = (v: string): v is PeriodKey => Object.hasOwn(PERIODS, v);

/** First day of the month `add` months after the month of `day` (YYYY-MM-DD). */
export function monthStart(day: string, add = 0): string {
  const [y, m] = day.split("-").map(Number) as [number, number], n = y * 12 + (m - 1) + add;
  return `${String(Math.floor(n / 12)).padStart(4, "0")}-${String((n % 12) + 1).padStart(2, "0")}-01`;
}
/** First day of the financial year that `day` falls in. */
export function yearStart(day: string, startMonth: number): string {
  const m = Number(day.slice(5, 7)); return monthStart(day, -((m - startMonth + 12) % 12));
}
/** The period, and the one of the same length just before it (the same months a year earlier for a financial year). */
export function period(key: PeriodKey, today: string, startMonth = 1): { from: string; to: string; beforeFrom: string; beforeTo: string } {
  const now = monthStart(today), at = (from: string, to: string, back: number) => ({ from, to, beforeFrom: monthStart(from, -back), beforeTo: monthStart(to, -back) });
  if (key === "month") return at(now, monthStart(now, 1), 1);
  if (key === "last_month") return at(monthStart(now, -1), now, 1);
  if (key === "quarter") return at(monthStart(now, -3), now, 3);
  if (key === "12m") return at(monthStart(now, -12), now, 12);
  const start = yearStart(today, startMonth);
  return key === "year" ? at(start, monthStart(now, 1), 12) : at(monthStart(start, -12), start, 12);
}
