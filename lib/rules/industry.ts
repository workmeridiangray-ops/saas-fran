/** Which specialised tools suit which kind of business. Any company can open any of them; its own come first. */
export const TOOLS = {
  food: { href: "/industry/food", label: "Food safety", about: "Temperature checks with safe ranges, and the cleaning schedule.", for: ["restaurants"] },
  print: { href: "/industry/jobs?kind=print", label: "Print jobs", about: "Orders from artwork check through production to collection, with reprints.", for: ["printing"] },
  printers: { href: "/industry/printers", label: "Printers", about: "What's working, what's running low and what's down.", for: ["printing"] },
  returns: { href: "/industry/returns", label: "Returns", about: "Why things come back, what was done and what went back on the shelf.", for: ["retail"] },
  notices: { href: "/industry/notices", label: "Product notices", about: "Recalls and compliance notices that every branch must answer.", for: ["retail", "restaurants"] },
  batches: { href: "/industry/batches", label: "Batches and trainers", about: "Classes, qualified trainers, attendance and results.", for: ["education"] },
  service: { href: "/industry/jobs?kind=service", label: "Service jobs", about: "Appointments, technicians, checklists, evidence and warranty.", for: ["services"] },
} as const;
export type Kind = "print" | "service";
export const FLOW: Record<Kind, string[]> = { print: ["queued", "printing", "finishing", "ready", "collected"], service: ["scheduled", "on_site", "done"] };
export const STAGE: Record<string, string> = { queued: "Queued", printing: "Printing", finishing: "Finishing", ready: "Ready to collect", collected: "Collected", scheduled: "Scheduled", on_site: "On site", done: "Done", cancelled: "Cancelled" };
export const nextStages = (kind: Kind, stage: string) => { const f = FLOW[kind], i = f.indexOf(stage); return i < 0 || i === f.length - 1 ? [] : [f[i + 1]!, f[i - 1]].filter((x): x is string => !!x); };
export const inRange = (c: number, min: number | null, max: number | null) => (min === null || c >= min) && (max === null || c <= max);
export const rangeText = (min: number | null, max: number | null) => (min === null ? `${max} °C or below` : max === null ? `${min} °C or above` : `${min} to ${max} °C`);
/** Days until a repeating job is due again; negative means overdue. Never done counts as due today. */
export function dueIn(last: Date | string | null, everyDays: number, now = new Date()): number { if (!last) return 0; return Math.ceil((new Date(last).getTime() + everyDays * 864e5 - now.getTime()) / 864e5); }
