import { describe, expect, it } from "vitest";
import { inPlace, placeOf } from "./place";

const ID = "11111111-2222-3333-4444-555555555555";
describe("choosing a place", () => {
  it("accepts only a known kind and an id", () => {
    for (const k of ["branch", "region", "brand"]) expect(placeOf(`${k}:${ID}`)).toBe(`${k}:${ID}`);
    for (const bad of [undefined, "", "region:", `planet:${ID}`, `region:${ID}' or 1=1`, "branch:1"]) expect(placeOf(bad, true)).toBe("");
  });
  it("takes a department only where the work has one", () => { expect(placeOf(`dept:${ID}`)).toBe(""); expect(placeOf(`dept:${ID}`, true)).toBe(`dept:${ID}`); });
  it("names the department's column only when given one", () => { expect(inPlace("t.branch_id", 3)).not.toContain("department"); expect(inPlace("t.branch_id", 3, "t.department_id")).toContain("t.department_id = case split_part($3::text"); });
});
