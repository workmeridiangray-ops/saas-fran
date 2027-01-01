function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Not a 6-digit hex colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A company brand colour is accepted only if white text on it, and it on the page, are readable. */
export function isAcceptableBrand(hex: string, canvas = "#FAF8F5"): boolean {
  return contrastRatio(hex, "#FFFFFF") >= 4.5 && contrastRatio(hex, canvas) >= 4.5 && contrastRatio(hex, softBrand(hex)) >= 4.5;
}
/** The pale tint of a brand colour, used behind selected items. */
export function softBrand(hex: string): string {
  return "#" + [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.1).toString(16).padStart(2, "0")).join("").toUpperCase();
}
