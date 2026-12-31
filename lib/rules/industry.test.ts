import { describe, expect, it } from "vitest";
import { dueIn, inRange, nextStages, rangeText } from "./industry";
describe("industry tools", () => {
  it("checks a safe range with one or both ends", () => { expect(inRange(4, 1, 5)).toBe(true); expect(inRange(5.1, 1, 5)).toBe(false); expect(inRange(-20, null, -18)).toBe(true); expect(inRange(60, 63, null)).toBe(false); expect(rangeText(63, null)).toBe("63 °C or above"); });
  it("moves jobs one stage either way", () => { expect(nextStages("print", "queued")).toEqual(["printing"]); expect(nextStages("print", "ready")).toEqual(["collected", "finishing"]); expect(nextStages("service", "done")).toEqual([]); });
  it("says when cleaning is due", () => { const now = new Date("2026-03-10T12:00:00Z"); expect(dueIn(null, 7, now)).toBe(0); expect(dueIn("2026-03-09T12:00:00Z", 7, now)).toBe(6); expect(dueIn("2026-03-01T12:00:00Z", 7, now)).toBe(-2); });
});
