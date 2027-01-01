/** Checklist submission needs every required item answered; unticked required items block submit. */
export interface ChecklistItem { id: string; text: string; required: boolean }
export function missingRequired(items: ChecklistItem[], answers: Record<string, string | undefined>): ChecklistItem[] {
  return items.filter((i) => i.required && answers[i.id] !== "done" && answers[i.id] !== "na");
}
/** One line per item. "| optional" at the end means it may be left blank. */
export function parseChecklist(text: string): ChecklistItem[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const [t, o = ""] = line.split("|").map((x) => x.trim());
    if (!t || (o && !/^o(pt|pc)/i.test(o))) throw new Error(`Line ${i + 1}: use “Item text” or “Item text | optional”.`);
    return { id: `i${i + 1}`, text: t, required: !o };
  });
}
export const writeChecklist = (items: ChecklistItem[]) => items.map((i) => (i.required ? i.text : `${i.text} | optional`)).join("\n");
