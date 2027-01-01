import { describe, expect, it } from "vitest";
import { ES } from "@/lib/i18n-es";
import { IMPORTS, checkImport, codesOf, parseTable, type ImportKind } from "./import";

const none = { keys: new Set<string>(), suppliers: new Map([["fresh foods", "s1"]]) }, known = { ...none, branches: new Map([["hb1", "b1"], ["st1", "b2"]]), items: new Map([["mlk-1", "i1"]]), roles: new Map([["employee", "r1"]]) };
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
describe("people, counts and past sales", () => {
  const have = { keys: new Set<string>(), branches: new Map([["hb1", "b1"], ["st1", "b2"]]), items: new Map([["mlk-1", "i1"]]), roles: new Map([["employee", "r1"]]), month: "2026-06" };
  it("people: known roles and branches only, one row each", () => { const r = checkImport("people", "email;role;branches\nSam@Example.com;employee;hb1, ST1\nsam@example.com;Employee;\nbad;Boss;ZZ9", have); expect(r.rows).toEqual([{ email: "sam@example.com", role: "employee", branches: "hb1, ST1" }]); expect(codesOf(r.rows[0]!.branches!)).toEqual(["hb1", "st1"]); expect(r.problems.map((p) => p.line)).toEqual([3, 4, 4, 4]); expect(checkImport("people", "email,role\n" + "a@b.co,Employee\n".repeat(101), have).problems.length).toBe(1); });
  it("counts: decimals either way, no negatives, same item once per branch", () => { const r = checkImport("counts", "branch;item code;counted\nHB1;MLK-1;2,5\nST1;mlk-1;0\nhb1;mlk-1;3\nHB1;NOPE;1\nST1;MLK-1;-4", have); expect(r.rows.map((x) => x.counted)).toEqual(["2.5", "0"]); expect(r.problems.map((p) => p.line)).toEqual([4, 5, 6]); });
  it("sales: months in common forms, not in the future, amounts exact", () => { const r = checkImport("sales", "branch,month,gross,exclusions\nHB1,2026-05,\"1,250.20\",50\nhb1,04/2026,10,\nHB1,2026-07,10,\nHB1,13/2026,10,\nST1,2026-05-01,10,11\nHB1,2026-5,1,", have); expect(r.rows).toMatchObject([{ month: "2026-05", gross: "125020", exclusions: "5000" }, { month: "2026-04", gross: "1000", exclusions: "0" }]); expect(r.problems.map((p) => p.line)).toEqual([4, 5, 6, 7]); });
  it("branches: both coordinates or neither", () => { expect(checkImport("branches", "name,code,latitude,longitude\nPier,P1,40.7,-74\nDock,D1,40.7,\nBay,B1,91,0", have).problems.map((p) => p.line)).toEqual([3, 4]); });
});
describe("column names shown on the import page", () => {
  it("are accepted in both languages, and the example imports as it is", () => {
    for (const kind of Object.keys(IMPORTS) as ImportKind[]) { const { columns, example } = IMPORTS[kind];
      for (const head of [columns.map((c) => c.label), columns.map((c) => ES[c.label] ?? `no Spanish for ${c.label}`)]) { const r = checkImport(kind, [head, example].map((x) => x.join(";")).join("\n"), known); expect(r.problems, `${kind}: ${head.join()}`).toEqual([]); expect(r.unknown).toEqual([]); }
    }
  });
});
