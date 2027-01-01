import { describe, expect, it } from "vitest";
import { parseChecklist, writeChecklist } from "./checklist";
import { parseItems, writeItems } from "./inspection";
import { PAGE, pageOf, trim } from "./table";
import { idsOf, safeBack } from "@/lib/bulk";

describe("forms written one question to a line", () => {
  it("reads a checklist and writes it back the same", () => { const t = "Doors unlocked\nFloat counted | optional"; expect(parseChecklist(t).map((i) => i.required)).toEqual([true, false]); expect(writeChecklist(parseChecklist(t))).toBe(t); });
  it("says which line it couldn't read", () => { expect(() => parseChecklist("Fine\nOdd | sometimes")).toThrow("Line 2"); });
  it("reads the Spanish words too", () => { expect(parseChecklist("Caja | opcional")[0]!.required).toBe(false); expect(parseItems("Nevera | 5 | crítico")[0]!.critical).toBe(true); });
  it("writes an inspection back the same", () => { const t = "Clean | 2\nExtinguisher in date | 3 | critical"; expect(writeItems(parseItems(t))).toBe(t); });
});
describe("pages of a list", () => {
  it("reads the page, and ignores nonsense", () => { expect(pageOf("3").sql).toBe(`limit ${PAGE + 1} offset ${2 * PAGE}`); for (const v of [undefined, "0", "-1", "2;drop", "1e9"]) expect(pageOf(v).n).toBe(1); });
  it("drops the extra row", () => { const l = Array.from({ length: PAGE + 1 }, (_, i) => i); expect(trim(l)).toBe(true); expect(l).toHaveLength(PAGE); expect(trim([1])).toBe(false); });
});
describe("changing several at once", () => {
  it("keeps real ids, once each", () => { const a = "11111111-1111-1111-1111-111111111111"; expect(idsOf([a, a, "x"])).toEqual([a]); });
  it("only goes back to its own list", () => { expect(safeBack("/tasks?filter=mine", "/tasks")).toBe("/tasks?filter=mine"); for (const v of ["https://evil.test", "//evil.test", "/tasksevil", "/tickets"]) expect(safeBack(v, "/tasks")).toBe("/tasks"); });
});
