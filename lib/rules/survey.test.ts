import { describe, expect, it } from "vitest";
import { readAnswers, readQuestions, summarise } from "./survey";

const from = (o: Record<string, string>) => (k: string) => o[k] ?? "";
describe("feedback surveys", () => {
  const qs = readQuestions(from({ q1: " Clean? ", k1: "yes_no", q2: "", k2: "text", q3: "Speed", k3: "nonsense", q4: "Why?", k4: "text" }));
  it("skips empty questions and falls back to a score", () => expect(qs).toEqual([{ id: "q1", text: "Clean?", kind: "yes_no" }, { id: "q3", text: "Speed", kind: "score" }, { id: "q4", text: "Why?", kind: "text" }]));
  it("keeps only answers that fit", () => { expect(readAnswers(qs, from({ q1: "maybe", q3: "6", q4: "x".repeat(2000), q9: "5" }))).toEqual({ q4: "x".repeat(1000) }); expect(readAnswers(qs, from({ q1: "no", q3: "4" }))).toEqual({ q1: "no", q3: "4" }); });
  it("sums up each question over those who answered it", () => { const s = summarise(qs, [{ q1: "yes", q3: "5" }, { q1: "no", q3: "2" }, { q1: "yes" }, {}]); expect(s[0]).toMatchObject({ answered: 3, yes: 67 }); expect(s[1]).toMatchObject({ answered: 2, average: 3.5 }); expect(s[2]).toEqual({ question: qs[2], answered: 0 }); });
});
