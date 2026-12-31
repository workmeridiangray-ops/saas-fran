// A tiny DNS server that answers TXT questions from a map, so domain verification runs its real lookup.
import { createSocket } from "node:dgram";
export function startFakeDns(port = 5399) {
  const txt = new Map(), s = createSocket("udp4");
  s.on("message", (m, r) => {
    let i = 12; const labels = []; while (m[i]) { labels.push(m.subarray(i + 1, i + 1 + m[i]).toString()); i += m[i] + 1; } const qEnd = i + 5, vals = txt.get(labels.join(".").toLowerCase()) ?? [];
    const answers = vals.map((v) => { const b = Buffer.from(v), rd = Buffer.concat([Buffer.from([b.length]), b]), h = Buffer.alloc(12); h.writeUInt16BE(0xc00c, 0); h.writeUInt16BE(16, 2); h.writeUInt16BE(1, 4); h.writeUInt32BE(1, 6); h.writeUInt16BE(rd.length, 10); return Buffer.concat([h, rd]); });
    const head = Buffer.alloc(12); m.copy(head, 0, 0, 2); head.writeUInt16BE(vals.length ? 0x8180 : 0x8183, 2); head.writeUInt16BE(1, 4); head.writeUInt16BE(vals.length, 6);
    s.send(Buffer.concat([head, m.subarray(12, qEnd), ...answers]), r.port, r.address);
  });
  return new Promise((ok) => s.bind(port, "127.0.0.1", () => ok({ txt, close: () => s.close() })));
}
