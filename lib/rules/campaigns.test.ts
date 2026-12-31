import { describe, expect, it } from "vitest";
import { parseSteps, phase, span, stepsText } from "./campaigns";
describe("campaigns", () => {
  it("reads steps and which need proof, both ways", () => { const t = "Window poster | proof\nBrief the team"; const r = parseSteps(t); expect(r.steps).toEqual([{ id: "s1", text: "Window poster", proof: true }, { id: "s2", text: "Brief the team", proof: false }]); expect(stepsText(r.steps)).toBe(t); expect(parseSteps("x").error).toBeTruthy(); });
  it("knows what a campaign is doing today", () => { const c = { status: "approved", starts_on: "2026-03-10", ends_on: "2026-03-20" }; expect(["2026-03-09", "2026-03-10", "2026-03-20", "2026-03-21"].map((d) => phase(c, d))).toEqual(["Upcoming", "Running", "Running", "Ended"]); });
  it("places it in a month", () => { const c = { starts_on: "2026-02-20", ends_on: "2026-03-05" }; expect(span(c, "2026-02", 28)).toEqual({ from: 20, to: 28 }); expect(span(c, "2026-03", 31)).toEqual({ from: 1, to: 5 }); expect(span(c, "2026-04", 30)).toBeNull(); });
});
