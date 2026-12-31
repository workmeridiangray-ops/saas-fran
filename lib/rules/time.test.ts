import { describe, expect, it } from "vitest";
import { addDays, decimalHours, hm, lastMonth, monday, readPunches } from "./time";
describe("time and pay helpers", () => {
  it("writes hours", () => { expect(hm(450)).toBe("7 h 30 min"); expect(hm(480)).toBe("8 h"); expect(decimalHours(50)).toBe("0.83"); });
  it("finds weeks and months across year ends", () => { expect(monday("2026-01-04")).toBe("2025-12-29"); expect(monday("2026-01-05")).toBe("2026-01-05"); expect(addDays("2025-12-29", 6)).toBe("2026-01-04"); expect(lastMonth("2026-01-15")).toEqual(["2025-12-01", "2025-12-31"]); expect(lastMonth("2028-03-01")).toEqual(["2028-02-01", "2028-02-29"]); });
  it("reads punches in time order and ignores anything else sent", () => {
    const p = { branch: "P1", staff: "7", at: "2026-03-01T17:00:00Z", id: "b", fingerprint: "AAAA" }; const r = readPunches({ punches: [p, { ...p, at: "2026-03-01T09:00:00+00:00", id: "a", direction: "in" }] });
    expect(r.punches.map((x) => x.id)).toEqual(["a", "b"]); expect(JSON.stringify(r)).not.toContain("AAAA"); expect(r.punches[1]!.direction).toBe("toggle");
  });
  it("refuses a time without a zone, and bad shapes", () => { const p = { branch: "P1", staff: "7", id: "b" }; expect(readPunches({ punches: [{ ...p, at: "2026-03-01T17:00:00" }] }).error).toMatch(/zone/); expect(readPunches(null).error).toBeTruthy(); expect(readPunches({ punches: [{ ...p, at: "2026-03-01T17:00Z", direction: "up" }] }).error).toMatch(/direction/); });
});
