import { describe, expect, it } from "vitest";
import { drawMap, H, W, type Place } from "./map";

const at = (id: string, lat: number, lng: number): Place => ({ id, name: id, lat, lng, open: true });
describe("branch map", () => {
  it("fits every branch inside the picture, north up and east right", () => { const d = drawMap([at("NY", 40.7, -74), at("LA", 34, -118.2), at("MIA", 25.8, -80.2)], { z: 0 }); expect(d.pins.length).toBe(3); const [ny, la, mia] = d.pins; expect(ny!.x).toBeGreaterThan(la!.x); expect(ny!.y).toBeLessThan(mia!.y); for (const p of d.pins) { expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(W); expect(p.y).toBeLessThan(H); } expect(d.land.length).toBeGreaterThan(500); });
  it("puts neighbours in one pin until you zoom in", () => { const near = [at("A", 40.7, -74), at("B", 40.701, -74.001), at("C", 42.36, -71.06)]; expect(drawMap(near, { z: 0 }).pins.length).toBe(2); expect(drawMap(near.slice(0, 2), { z: 6, c: [-74.0005, 40.7005] }).pins.length).toBe(2); });
  it("copes with one branch, the poles and absurd zooms", () => { expect(drawMap([at("A", 40, 3)], { z: 0 }).pins[0]).toMatchObject({ x: W / 2 }); expect(drawMap([at("P", 90, 0), at("Q", -90, 0)], { z: 0 }).pins.length).toBe(2); expect(drawMap([at("A", 1, 1)], { z: 99 }).canZoomIn).toBe(false); expect(drawMap([at("A", 1, 1)], { z: -99 }).canZoomOut).toBe(false); });
  it("has a scale bar that is true", () => { const d = drawMap([at("A", 0, 0), at("B", 0, 10)], { z: 0 }); const gap = Math.abs(d.pins[0]!.x - d.pins[1]!.x); expect((gap / d.scale.px) * d.scale.km).toBeCloseTo(1112, -1); });
});
