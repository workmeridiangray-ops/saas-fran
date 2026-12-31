import { describe, expect, it } from "vitest";
import { bySection, isVisible, parseCustom, showValue, type FieldDef } from "./studio";
const f = (o: Partial<FieldDef> & { key: string }): FieldDef => ({ label: o.key, kind: "text", options: [], required: false, ...o });
const defs = [f({ key: "gas", kind: "checkbox" }), f({ key: "cert", required: true, show_if_key: "gas", show_if_value: "true" }), f({ key: "size", kind: "select", options: ["S", "L"] }), f({ key: "bays", kind: "number", required: true, show_if_key: "size", show_if_value: "L" })];
const get = (o: Record<string, string>) => (n: string) => o[n] ?? null;
describe("fields that depend on others", () => {
  it("are required only while they apply", () => { expect(parseCustom(defs, get({ cf_size: "S" })).error).toBeUndefined(); expect(parseCustom(defs, get({ cf_gas: "on" })).error).toMatch(/cert is required/); expect(parseCustom(defs, get({ cf_size: "L" })).error).toMatch(/bays is required/); });
  it("drop a value sent while they don't apply", () => expect(parseCustom(defs, get({ cf_cert: "sneaky", cf_size: "S" })).values).toEqual({ gas: false, size: "S" }));
  it("treat an unticked box as no", () => { const d = f({ key: "why", show_if_key: "gas", show_if_value: "false" }); expect(isVisible(d, () => "")).toBe(true); expect(isVisible(d, () => "true")).toBe(false); });
});
describe("links and sections", () => {
  const link = f({ key: "site", kind: "link", linkOptions: [{ value: "1", label: "SV-1 · Pier" }] });
  it("only accept a record on offer", () => { expect(parseCustom([link], get({ cf_site: "1" })).values).toEqual({ site: "1" }); expect(parseCustom([link], get({ cf_site: "2" })).error).toMatch(/from the list/); expect(showValue(link, "1")).toBe("SV-1 · Pier"); expect(showValue(link, "9")).toMatch(/can't see/); });
  it("group fields, unsectioned first", () => expect(bySection([f({ key: "a", section: "Safety" }), f({ key: "b" }), f({ key: "c", section: "Safety" })]).map((g) => [g.section, g.defs.map((d) => d.key)])).toEqual([["", ["b"]], ["Safety", ["a", "c"]]]));
});
