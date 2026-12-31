import type { Answer, TemplateItem } from "@/lib/rules/inspection";

/** Inspections kept on this device (IndexedDB). Every entry belongs to one person, so a shared tablet never mixes people's work. */
export interface Photo { key: string; itemId: string; name: string; blob: Blob; sent?: boolean }
export interface Saved {
  id: string; user: string; company: string; companyName: string; branch: string; template: string; scheduled_for: string; items: TemplateItem[];
  answers: Record<string, Answer>; comments: Record<string, string>; photos: Photo[];
  state: "open" | "queued" | "synced" | "conflict"; clientKey: string; performedAt?: string; error?: string; score?: number; findings?: Record<string, string>; other?: { by: string; at: string };
}
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("nm-inspections", 1); r.onupgradeneeded = () => r.result.createObjectStore("saved", { keyPath: ["user", "id"] }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open(); try { return await new Promise<T>((ok, no) => { const t = db.transaction("saved", mode), r = fn(t.objectStore("saved")); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); }
}
export const all = () => tx<Saved[]>("readonly", (s) => s.getAll() as IDBRequest<Saved[]>);
export const put = (v: Saved) => tx("readwrite", (s) => s.put(v));
export const drop = (v: Pick<Saved, "user" | "id">) => tx("readwrite", (s) => s.delete([v.user, v.id]));

/** Merge a fresh download into what's here. Work in progress on this device is never overwritten; untouched copies that are no longer scheduled go. */
export function merge(here: Saved[], fresh: Pick<Saved, "id" | "branch" | "template" | "scheduled_for" | "items">[], who: { user: string; company: string; companyName: string }, newKey: () => string): { save: Saved[]; remove: Saved[] } {
  const mine = here.filter((x) => x.user === who.user && x.company === who.company), byId = new Map(mine.map((x) => [x.id, x]));
  const touched = (x: Saved) => x.state !== "open" || Object.keys(x.answers).length > 0 || x.photos.length > 0 || Object.values(x.comments).some((c) => c.trim() !== "");
  const save = fresh.flatMap((f) => { const cur = byId.get(f.id); if (cur && cur.state !== "open") return []; return [cur ? { ...cur, branch: f.branch, template: f.template, scheduled_for: f.scheduled_for, items: f.items } : { ...f, ...who, answers: {}, comments: {}, photos: [], state: "open" as const, clientKey: newKey() }]; });
  const ids = new Set(fresh.map((f) => f.id));
  return { save, remove: mine.filter((x) => !ids.has(x.id) && !touched(x)) };
}
