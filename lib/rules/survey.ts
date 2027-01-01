/** Extra questions on a feedback survey, and the answers a visitor may give to them. */
export type QuestionKind = "score" | "yes_no" | "text";
export interface Question { id: string; text: string; kind: QuestionKind }
export const MAX_QUESTIONS = 5;
export const KINDS: Record<QuestionKind, string> = { score: "Score from 1 to 5", yes_no: "Yes or no", text: "Words" };

export function readQuestions(get: (name: string) => string): Question[] {
  const out: Question[] = [];
  for (let i = 1; i <= MAX_QUESTIONS; i++) { const text = get(`q${i}`).trim().slice(0, 200), kind = get(`k${i}`); if (text) out.push({ id: `q${i}`, text, kind: Object.hasOwn(KINDS, kind) ? (kind as QuestionKind) : "score" }); }
  return out;
}
/** Keeps only answers that fit a question that was asked. Every extra question may be left empty. */
export function readAnswers(questions: Question[], get: (name: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const q of questions) { const v = get(q.id).trim(); if (q.kind === "score" ? /^[1-5]$/.test(v) : q.kind === "yes_no" ? v === "yes" || v === "no" : v !== "") out[q.id] = v.slice(0, 1000); }
  return out;
}
export interface Summary { question: Question; answered: number; average?: number; yes?: number }
export function summarise(questions: Question[], answers: Record<string, string>[]): Summary[] {
  return questions.map((question) => { const got = answers.map((a) => a[question.id]).filter((v): v is string => v !== undefined), n = got.length;
    return { question, answered: n, ...(n > 0 && question.kind === "score" && { average: got.reduce((s, v) => s + Number(v), 0) / n }), ...(n > 0 && question.kind === "yes_no" && { yes: Math.round((got.filter((v) => v === "yes").length / n) * 100) }) }; });
}
