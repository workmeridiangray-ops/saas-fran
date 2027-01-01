import { geoMercator, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import fine from "world-atlas/countries-50m.json";
import coarse from "world-atlas/countries-110m.json";

/** Country outlines (public domain, Natural Earth) drawn on our own server: no map provider, key or outside request. */
type World = Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
export const W = 960, H = 540, PIN = 22;
export interface Place { id: string; name: string; lat: number; lng: number; open: boolean }
export interface Pin { x: number; y: number; places: Place[]; label?: "left" | "right" }
export interface View { z: number; c?: [number, number] }
export interface Drawn { land: string; borders: string; pins: Pin[]; scale: { km: number; px: number }; centre: [number, number]; canZoomIn: boolean; canZoomOut: boolean }

const shapes = (t: unknown) => { const w = t as World; return { land: feature(w, w.objects.land), borders: mesh(w, w.objects.countries, (a, b) => a !== b) }; };
let near: ReturnType<typeof shapes> | undefined, far: ReturnType<typeof shapes> | undefined;   // unpacked once, on first use
const WORLD = W / (2 * Math.PI), CLOSE = W / (0.02 * (Math.PI / 180));
export function drawMap(places: Place[], view: View): Drawn {
  const at = places.map((p) => [p.lng, Math.max(-84, Math.min(84, p.lat))] as [number, number]), proj = geoMercator().fitExtent([[90, 60], [W - 90, H - 60]], { type: "MultiPoint", coordinates: at });
  const widest = W / (Math.PI / 180), spread = at.some((q) => q[0] !== at[0]![0] || q[1] !== at[0]![1]);   // a single place has no extent to fit: show about one degree around it
  const fit = spread ? Math.min(proj.scale(), widest) : widest, middle = spread ? proj.invert!([W / 2, H / 2])! : at[0]!, centre = view.c ?? (middle as [number, number]), want = fit * 2 ** view.z, least = Math.min(WORLD, fit), k = Math.max(least, Math.min(CLOSE, want));
  const p = geoMercator().center(centre).scale(k).translate([W / 2, H / 2]).clipExtent([[-20, -20], [W + 20, H + 20]]), path = geoPath(p).digits(1), shape = k > WORLD * 3 ? (near ??= shapes(fine)) : (far ??= shapes(coarse));
  const pins: Pin[] = [];
  places.forEach((place, i) => { const [x, y] = p(at[i]!)!; if (x < 0 || y < 0 || x > W || y > H) return; const beside = pins.find((q) => Math.hypot(q.x - x, q.y - y) < PIN); if (beside) beside.places.push(place); else pins.push({ x, y, places: [place] }); });
  // Names go beside their pin only where they cover neither another pin nor another name; every name is in the list below the map.
  const taken = pins.map((q) => [q.x - 12, q.y - 12, q.x + 12, q.y + 12]), free = (b: number[], own: number) => b[0]! >= 4 && b[2]! <= W - 4 && taken.every((t, i) => i === own || b[2]! < t[0]! || b[0]! > t[2]! || b[3]! < t[1]! || b[1]! > t[3]!);
  pins.forEach((q, i) => { const w = labelOf(q).length * 8 + 8; for (const side of ["right", "left"] as const) { const b = side === "right" ? [q.x + 14, q.y - 9, q.x + 14 + w, q.y + 9] : [q.x - 14 - w, q.y - 9, q.x - 14, q.y + 9]; if (free(b, i)) { q.label = side; taken.push(b); break; } } });
  const kmPerPx = (6371 * Math.cos((centre[1] * Math.PI) / 180)) / k, km = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((n) => n / kmPerPx <= 160) ?? 0.1;
  return { land: path(shape.land) ?? "", borders: path(shape.borders) ?? "", pins, scale: { km, px: km / kmPerPx }, centre: [Number(centre[0].toFixed(4)), Number(centre[1].toFixed(4))], canZoomIn: k < CLOSE, canZoomOut: k > least };
}
export const labelOf = (p: Pin) => (p.places.length === 1 ? p.places[0]!.name : String(p.places.length));
