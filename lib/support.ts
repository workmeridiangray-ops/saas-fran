import type { Tone } from "@/components/ui";
/** "open" waits for us, "waiting" waits for the customer. Each side reads the same words. */
export const HELP_STATUS: Record<string, string> = { open: "With support", waiting: "Answered", solved: "Solved" };
export const HELP_TONE: Record<string, Tone> = { open: "info", waiting: "warn", solved: "ok" };
