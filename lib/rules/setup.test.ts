import { describe, expect, it } from "vitest";
import { journal, type Entry } from "./accounting";
import { monthStart, period, yearStart } from "./fiscal";
import { parseProse } from "./prose";

describe("financial year", () => {
  it("starts in the company's own month", () => { expect(yearStart("2026-03-31", 4)).toBe("2025-04-01"); expect(yearStart("2026-04-01", 4)).toBe("2026-04-01"); expect(yearStart("2026-07-09", 1)).toBe("2026-01-01"); });
  it("crosses a year end", () => { expect(monthStart("2026-01-15", -1)).toBe("2025-12-01"); expect(monthStart("2026-12-15", 1)).toBe("2027-01-01"); });
  it("compares like with like", () => {
    expect(period("last_month", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2026-01-01", beforeFrom: "2025-11-01", beforeTo: "2025-12-01" });
    expect(period("year", "2026-06-10", 4)).toEqual({ from: "2026-04-01", to: "2026-07-01", beforeFrom: "2025-04-01", beforeTo: "2025-07-01" });
    expect(period("last_year", "2026-06-10", 4)).toEqual({ from: "2025-04-01", to: "2026-04-01", beforeFrom: "2024-04-01", beforeTo: "2025-04-01" });
  });
});
describe("accounting export", () => {
  const e = (kind: Entry["kind"], amount: number): Entry => ({ kind, amount, day: "2026-05-31", number: "N1", party: "Lake", branch: "Harbour" });
  it("always balances", () => {
    const rows = journal([e("royalty", 12345), e("credit", 5), e("partner_payment", 100), e("sales", -250), e("supplier_invoice", 999), e("supplier_payment", 999), e("sales", 0)], {}, "USD");
    const sum = (i: number) => rows.reduce((n, r) => n + Math.round(Number(r[i] || 0) * 100), 0);
    expect(rows).toHaveLength(12); expect(sum(7)).toBe(sum(8));
  });
  it("uses the company's codes and swaps sides for a negative month", () => {
    expect(journal([e("sales", -250)], { sales: "4000" }, "USD")).toEqual([["2026-05-31", "Sales, own branch", "N1", "Lake", "Harbour", "4000", "Sales", "2.50", "", "USD"], ["2026-05-31", "Sales, own branch", "N1", "Lake", "Harbour", "", "Takings to bank", "", "2.50", "USD"]]);
  });
});
describe("plain-text pages", () => {
  it("knows headings, lists and paragraphs, and nothing else", () => expect(parseProse("# One\ntwo\nthree\n\n- a\n- b\n\n<b>x</b>")).toEqual([{ kind: "h", text: "One" }, { kind: "p", text: "two\nthree" }, { kind: "ul", items: ["a", "b"] }, { kind: "p", text: "<b>x</b>" }]));
});
