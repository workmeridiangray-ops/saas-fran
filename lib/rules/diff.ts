/** Line-by-line comparison of two texts: what stayed, what went and what is new. */
export type DiffLine = { kind: "same" | "gone" | "new"; text: string };
const MAX = 2000;   // beyond this a full comparison is too slow, so the texts are shown one after the other
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r/g, "").split("\n"), b = after.replace(/\r/g, "").split("\n"), out: DiffLine[] = [];
  let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e), line = (kind: DiffLine["kind"]) => (text: string) => { out.push({ kind, text }); };
  a.slice(0, s).forEach(line("same"));
  if (x.length > MAX || y.length > MAX) { x.forEach(line("gone")); y.forEach(line("new")); }
  else {
    const w = y.length + 1, t = new Uint16Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
    let i = 0, j = 0; while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { line("same")(x[i]!); i++; j++; }
      else if (i < x.length && (j === y.length || t[(i + 1) * w + j]! >= t[i * w + j + 1]!)) line("gone")(x[i++]!); else line("new")(y[j++]!); }
  }
  a.slice(a.length - e).forEach(line("same")); return out;
}
