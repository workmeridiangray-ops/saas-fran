import { describe, expect, it } from "vitest";
import { ES } from "@/lib/i18n-es";
import { IMPORTS, checkImport, parseTable, type ImportKind } from "./import";

const none = { keys: new Set<string>(), suppliers: new Map([["fresh foods", "s1"]]) };
describe("spreadsheet import", () => {
  it("reads commas, semicolons, tabs, quotes and a byte-order mark", () => {
    expect(parseTable('\uFEFFName,Code\r\n"Pier, ""North""",P1\r\n\r\n')).toEqual([["Name", "Code"], ['Pier, "North"', "P1"]]);
    expect(parseTable("Nombre;Código\nPuerto;P1")).toEqual([["Nombre", "Código"], ["Puerto", "P1"]]);
    expect(parseTable('a\tb\n"x\ny"\tz')).toEqual([["a", "b"], ["x\ny", "z"]]);
  });
  it("accepts English or Spanish column names in any order and reports ones it ignores", () => {
    const r = checkImport("branches", "código,Nombre,Colour\nhb1,Harbour,red", none); expect(r.problems).toEqual([]); expect(r.rows[0]).toMatchObject({ name: "Harbour", code: "HB1" }); expect(r.unknown).toEqual(["Colour"]);
  });
  it("names the line of every problem", () => {
    const r = checkImport("branches", "name,code,time zone\nA1 Shop,A1,\n,B1,\nPier,P1,Mars/Base\nPier 2,a1,", none); expect(r.problems.map((p) => p.line)).toEqual([3, 4, 5]); expect(r.problems[2]!.text).toBe("The same as line 2.");
  });
  it("skips what is already there", () => { const r = checkImport("suppliers", "name\nFresh Foods\nNew Co", { keys: new Set(["fresh foods"]) }); expect(r.skipped).toBe(1); expect(r.rows.length).toBe(1); });
  it("turns prices and tax into whole units without rounding", () => {
    expect(checkImport("items", "supplier,sku,name,price,tax\nFresh Foods,M1,Milk,\"1,250.20\",8.25%", none).rows[0]).toMatchObject({ price: "125020", tax: "825" });
    expect(checkImport("items", "supplier,sku,name,price\nFresh Foods,M1,Milk,1.999\nGhost,M2,Bread,2", none).problems.length).toBe(2);
  });
  it("needs its required columns, and has a limit", () => { expect(checkImport("items", "sku,name\nA,B", none).problems.length).toBe(2); expect(checkImport("suppliers", "name\n" + "x1\n".repeat(1001), none).problems.length).toBe(1); });
});
describe("column names shown on the import page", () => {
  it("are accepted in both languages, and the example imports as it is", () => {
    for (const kind of Object.keys(IMPORTS) as ImportKind[]) { const { columns, example } = IMPORTS[kind];
      for (const head of [columns.map((c) => c.label), columns.map((c) => ES[c.label] ?? `no Spanish for ${c.label}`)]) { const r = checkImport(kind, [head, example].map((x) => x.join(";")).join("\n"), none); expect(r.problems, `${kind}: ${head.join()}`).toEqual([]); expect(r.unknown).toEqual([]); }
    }
  });
});
