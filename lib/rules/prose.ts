/** Plain text with "# headings" and "- lists". Anything else, HTML included, stays text. */
export type Block = { kind: "h" | "p"; text: string } | { kind: "ul"; items: string[] };
export function parseProse(text: string): Block[] {
  const out: Block[] = []; let open = false;
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const last = out[out.length - 1];
    if (!line.trim()) { open = false; continue; }
    if (/^#{1,3}\s/.test(line)) { out.push({ kind: "h", text: line.replace(/^#+\s+/, "").trim() }); open = false; }
    else if (/^\s*[-*]\s+/.test(line)) { const item = line.replace(/^\s*[-*]\s+/, ""); if (open && last?.kind === "ul") last.items.push(item); else out.push({ kind: "ul", items: [item] }); open = true; }
    else if (open && last?.kind === "p") last.text += `\n${line}`;
    else { out.push({ kind: "p", text: line }); open = true; }
  }
  return out;
}
