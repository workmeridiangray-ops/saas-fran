/** "Open¦do" marks a meaning for the translator; people see "Open". */
const shown = (text: string) => text.replace(/¦\w+/, "");
/** Fills {0}, {1}… Nothing, true and false leave a gap, as they do in JSX. */
export const fill = (text: string, args: unknown[]) => (args.length === 0 ? text : text.replace(/\{(\d+)\}/g, (_, i) => { const v = args[Number(i)]; return v === null || v === undefined || typeof v === "boolean" ? "" : String(v); }));
/** Looks a phrase up. Spaces and separators around it don't matter. Without a translation the English is used, never a blank. */
export function lookup(dict: Record<string, string>, text: string, args: unknown[] = []): string {
  const m = /^([\s·/,:]*)([\s\S]*?)(\s*)$/.exec(text)!; const hit = dict[m[2]!]; return fill(hit === undefined ? shown(text) : m[1] + hit + m[3], args);
}
/** Finished sentences (results of actions, database refusals, notifications) arrive with the names and numbers already in them, so they are matched against phrases with gaps. */
export function matcher(dict: Record<string, string>, sentences: Record<string, string>) {
  let patterns: { re: RegExp; to: string }[] | null = null; const norm = (s: string) => s.replace(/^./, (c) => c.toLowerCase()).replace(/\.$/, "");
  const plain = new Map(Object.entries(sentences).map(([k, v]) => [norm(k), v]));
  // A gap may hold one of the app's own words: a label ("Cost"), or a status or thing written small ("approved", "branches").
  const word = (x: string) => { if (dict[x] !== undefined && /^\p{Lu}/u.test(x)) return dict[x]; const up = dict[x.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())]; return /^[a-z_ ]+$/.test(x) && up ? up.toLowerCase() : x; };
  const one = (text: string): string | null => {
    const exact = sentences[text] ?? dict[text]; if (exact !== undefined) return exact; const upper = /^\p{Lu}/u.test(text), dot = text.endsWith("."), shape = (s: string) => (upper ? s.replace(/^([¿¡]?)(.)/u, (_, a, b) => a + b.toUpperCase()) : s).replace(/\.?$/, dot ? "." : "");
    const loose = plain.get(norm(text)); if (loose !== undefined) return shape(loose);
    patterns ??= Object.entries(sentences).filter(([k]) => /\{\d+\}/.test(k) && /[a-z]{3}/i.test(k)).sort((a, b) => b[0].length - a[0].length).map(([k, to]) => ({ to, re: new RegExp("^" + norm(k).replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\d+)\}/g, "([\\s\\S]*?)") + "$", "i") }));
    for (const p of patterns) { const m = p.re.exec(norm(text)); if (m) return shape(fill(p.to, m.slice(1).map(word))); } return null;
  };
  return (text: string): string => one(text) ?? text.split(/(?<=[.!?])\s+/).map((s) => one(s) ?? s).join(" ");
}
