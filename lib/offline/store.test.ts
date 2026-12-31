import { describe, expect, it } from "vitest";
import { merge, type Saved } from "./store";
const who = { user: "u", company: "c", companyName: "Co" }, item = { id: "i1", text: "Clean", weight: 1, critical: false }, fresh = (id: string) => ({ id, branch: "B", template: "T", scheduled_for: "2026-01-01", items: [item] });
const s = (id: string, o: Partial<Saved> = {}): Saved => ({ ...fresh(id), ...who, answers: {}, comments: {}, photos: [], state: "open", clientKey: "k-" + id, ...o });
describe("downloading inspections to a device", () => {
  it("adds new ones with their own key", () => expect(merge([], [fresh("a")], who, () => "new").save).toMatchObject([{ id: "a", clientKey: "new", state: "open" }]));
  it("keeps answers already given, and never touches one waiting to sync", () => {
    const r = merge([s("a", { answers: { i1: "fail" } }), s("b", { state: "queued", answers: { i1: "pass" } })], [fresh("a"), fresh("b")], who, () => "x");
    expect(r.save).toHaveLength(1); expect(r.save[0]).toMatchObject({ id: "a", answers: { i1: "fail" }, clientKey: "k-a" });
  });
  it("removes untouched copies that are no longer scheduled, but never someone's work", () => expect(merge([s("a"), s("b", { comments: { i1: "note" } }), s("c", { user: "other" })], [], who, () => "x").remove.map((x) => x.id)).toEqual(["a"]));
});
