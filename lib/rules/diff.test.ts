import { describe, expect, it } from "vitest";
import { diffLines } from "./diff";
const show = (a: string, b: string) => diffLines(a, b).map((l) => ({ same: " ", gone: "-", new: "+" })[l.kind] + l.text).join("\n");
describe("comparing two versions of a document", () => {
  it("shows what went and what is new, in place", () => expect(show("one\ntwo\nthree\nfour", "one\n2\nthree\nfour\nfive")).toBe(" one\n-two\n+2\n three\n four\n+five"));
  it("says nothing changed when nothing did", () => expect(diffLines("a\r\nb", "a\nb").every((l) => l.kind === "same")).toBe(true));
  it("always adds up to both texts", () => { const a = "q\nw\ne\nr\nt\nw", b = "w\ne\ne\nt\nq\nw", d = diffLines(a, b); expect(d.filter((l) => l.kind !== "new").map((l) => l.text).join("\n")).toBe(a); expect(d.filter((l) => l.kind !== "gone").map((l) => l.text).join("\n")).toBe(b); });
  it("copes with very long texts", () => expect(diffLines("x\n".repeat(5000), "y\n".repeat(5000)).length).toBeGreaterThan(9000));
});
