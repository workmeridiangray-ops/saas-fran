import { describe, expect, it } from "vitest";
import { COLS, indent, isSafeHref, moveTo, parseBlocks, place, resize, standardLayout, unfinished, withAllFields, type Block } from "./layout";
import type { FieldDef } from "./studio";

const b = (id: string, w = 6, gap = 0, x: Partial<Block> = {}): Block => ({ id, kind: "heading", w, gap, text: id, ...x });
const ids = (x: Block[]) => x.map((y) => y.id).join("");
const f = (key: string, x: Partial<FieldDef> = {}): FieldDef => ({ key, label: key, kind: "text", options: [], required: false, ...x });

describe("placing blocks", () => {
  it("fills a row, then starts the next, keeping the empty columns asked for", () => expect(place([b("a", 4), b("b", 4, 2), b("c", 6), b("d", 6)])).toEqual([{ row: 1, start: 1 }, { row: 1, start: 7 }, { row: 2, start: 1 }, { row: 2, start: 7 }]));
  it("a block that wraps keeps its space on the left", () => expect(place([b("a", 1), b("b", 7, 5)])).toEqual([{ row: 1, start: 1 }, { row: 2, start: 6 }]));
  it("moves in the order, and towards the column it was dropped on", () => {
    const x = [b("a", 4), b("b", 4), b("c", 4)]; expect(ids(moveTo(x, "c", 0))).toBe("cab"); expect(ids(moveTo(x, "a", 99))).toBe("bca"); expect(moveTo(x, "zz", 0)).toBe(x);
    const y = moveTo([b("a", 4), b("b", 4)], "b", 1, 9); expect([y[1]!.gap, place(y)[1]]).toEqual([4, { row: 1, start: 9 }]);
    expect(moveTo([b("a", 4), b("b", 4)], "b", 1, 12)[1]!.gap).toBe(4);
  });
  it("never lets a block leave the page", () => { expect(resize([b("a", 6, 6)], "a", 10)[0]).toMatchObject({ w: 10, gap: 2 }); expect(resize([b("a")], "a", 0)[0]!.w).toBe(2); expect(indent([b("a", 8)], "a", 9)[0]!.gap).toBe(4); });
  it("whatever is done to them, every block stays inside the twelve columns and no two overlap", () => {
    let x = [b("a", 3), b("b", 5, 1), b("c", 12), b("d", 2), b("e", 7, 3)], s = 7; const r = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 500; i++) { const id = "abcde"[r(5)]!, k = r(3); x = k === 0 ? moveTo(x, id, r(6), 1 + r(12)) : k === 1 ? resize(x, id, r(15)) : indent(x, id, r(15)); const p = place(x), cells = new Set<string>();
      x.forEach((y, n) => { for (let c = p[n]!.start; c < p[n]!.start + y.w; c++) { expect(c).toBeLessThanOrEqual(COLS); const k2 = `${p[n]!.row}:${c}`; expect(cells.has(k2)).toBe(false); cells.add(k2); } }); } });
});
describe("reading blocks", () => {
  const known = { kinds: ["heading", "text", "picture", "links", "number", "report", "list", "line"], reports: ["r1"], datasets: ["tasks"], lists: ["tasks"], files: ["p1"] }, read = (x: unknown) => parseBlocks(JSON.stringify(x), known);
  it("keeps what each kind uses and nothing else", () => expect(read([{ id: "a", kind: "heading", w: 99, gap: 5, text: " Hi ", onclick: "x", file: "p9" }])).toEqual([{ id: "a", kind: "heading", w: 12, gap: 0, text: "Hi" }]));
  it("gives every block its own id", () => expect(new Set(read([{ id: "a", kind: "line" }, { id: "a", kind: "line" }, { kind: "line" }]).map((x) => x.id)).size).toBe(3));
  it.each([[{}], ["no"], [[{ kind: "script" }]], [[null]], [[{ kind: "report", report: "other" }]], [[{ kind: "picture", file: "p9" }]], [[{ kind: "links", links: [{ label: "x", href: "javascript:alert(1)" }] }]], [Array(61).fill({ kind: "line" })], [Array(13).fill({ kind: "number", dataset: "tasks" })]])("refuses %j", (x) => expect(() => read(x)).toThrow());
  it("allows only safe addresses", () => { for (const ok of ["/tasks?view=board", "https://example.com", "https://example.com/a?b#c", "mailto:a@b.co", "tel:+3455"]) expect([ok, isSafeHref(ok)]).toEqual([ok, true]); for (const no of ["//evil.com", "/\\evil.com", "http://a.com", "https://good.com@evil.com/", "data:text/html,x", " javascript:x", "java\nscript:x"]) expect([no, isSafeHref(no)]).toEqual([no, false]); });
  it("says what's missing before it can be published", () => { expect(unfinished([b("a")])).toBeNull(); expect(unfinished([b("a", 6, 0, { kind: "picture", file: "p1" })])).toMatch(/Describe/); expect(unfinished([b("a", 6, 0, { kind: "links", links: [{ label: "", href: "/" }] })])).toMatch(/name and an address/); });
});
describe("record layouts", () => {
  const defs = [f("a"), f("b", { section: "More" }), f("c", { required: true })];
  it("starts as the screen looks today", () => expect(standardLayout(defs).map((x) => x.field ?? `#${x.text}`)).toEqual(["a", "c", "#More", "b"]));
  it("drops archived fields, and never loses a new one", () => expect(withAllFields([b("t"), b("x", 6, 0, { kind: "field", field: "gone" }), b("y", 12, 0, { kind: "field", field: "b" }), b("z", 12, 0, { kind: "field", field: "b" })], defs).map((x) => x.field ?? "#")).toEqual(["#", "b", "a", "c"]));
});
