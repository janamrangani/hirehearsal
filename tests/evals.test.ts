import { describe, expect, it } from "vitest";
import { samples, transcript } from "@/evals/data";
import { agreement, alwaysAverage, likelyRange, sameOrder, type Pair } from "@/evals/metrics";
import { buildReport } from "@/evals/report";
import { activeSeconds } from "@/lib/duration";
import { readFeedback } from "@/lib/feedback";

const pairs = (...scores: [human: number, ai: number][]): Pair[] => scores.map(([human, ai], i) => ({ group: `g${i % 3}`, human, ai }));

describe("comparing scores", () => {
  it("calls identical scores perfect", () => {
    expect(agreement(pairs([2, 2], [5, 5], [9, 9]))).toEqual({ gap: 0, same: 1, within1: 1, bias: 0, kappa: 1 });
  });

  it("matches numbers worked out by hand", () => {
    const a = agreement(pairs([2, 3], [5, 5], [8, 5]));
    expect(a.gap).toBeCloseTo(4 / 3);
    expect(a.same).toBeCloseTo(1 / 3);
    expect(a.within1).toBeCloseTo(2 / 3);
    expect(a.bias).toBeCloseTo(-2 / 3);
    // AI 3 against 2, 5, 8: 1 + 4 + 25. AI 5 against them, twice: 9 + 0 + 9.
    expect(a.kappa).toBeCloseTo(1 - 10 / 3 / (66 / 9));
  });

  it("gives no credit for luck", () => {
    const flat = alwaysAverage(pairs([2, 0], [5, 0], [8, 0]));
    expect(flat.gap).toBeCloseTo(2);
    expect(flat.kappa).toBeCloseTo(0);
    expect(agreement(pairs([5, 5], [5, 5])).kappa).toBeNull();
  });

  it("goes below zero when the scores are backwards", () => {
    expect(agreement(pairs([1, 9], [5, 5], [9, 1])).kappa).toBeLessThan(0);
  });

  it("checks the order only within a question, and never counts a tie as right", () => {
    const p = (group: string, human: number, ai: number) => ({ group, human, ai });
    expect(sameOrder([p("a", 2, 3), p("a", 8, 6), p("a", 8, 7), p("a", 5, 6), p("b", 1, 9)])).toEqual({ right: 4, total: 5 });
  });

  it("gives a range that holds the result and never changes between runs", () => {
    const p = pairs([2, 3], [5, 5], [8, 5], [7, 7], [3, 6], [9, 8]);
    const [low, high] = likelyRange(p, (a) => a.gap);
    expect(low).toBeLessThanOrEqual(agreement(p).gap);
    expect(high).toBeGreaterThanOrEqual(agreement(p).gap);
    expect(likelyRange(p, (a) => a.gap)).toEqual([low, high]);
  });
});

describe("sample answers", () => {
  it("are 78 complete answers with their own ids", () => {
    const answers = samples.flatMap((s) => s.answers);
    expect(answers).toHaveLength(78);
    expect(new Set(answers.map((a) => a.id)).size).toBe(78);
    // An answer, or an answer, follow-up and answer. Never ends on a question.
    expect(answers.every((a) => a.turns.length % 2 === 1 && a.turns.every((t) => t.trim()))).toBe(true);
    expect(samples.every((s) => s.lookFor.length === 3)).toBe(true);
  });

  it("are written out the way the interview page does it", () => {
    expect(transcript("Q", ["A", "F", "B"])).toBe("Interviewer: Q\nCandidate: A\nInterviewer: F\nCandidate: B");
  });

  it("make a report that leads with the newest round", () => {
    const ids = samples.flatMap((s) => s.answers.map((a) => a.id));
    const human = Object.fromEntries(ids.map((id, i) => [id, (i % 10) + 1]));
    const ai = Object.fromEntries(ids.map((id, i) => [id, [id === "r01a" ? (i % 10) - 7 : (i % 10) + 1, (i % 10) + 1]]));
    const report = buildReport(samples, human, ai, "pretend-model", human);
    expect(report).toContain("**97%**");
    expect(report).toContain("**r01a: person 9, AI 1**");
    expect(report).toContain("scored 30 sample answers");
    expect(report).toContain("using the 48 earlier answers");
    expect(report).not.toMatch(/undefined|NaN/);
  });
});

describe("reading the AI's reply", () => {
  it.each([
    ['{"score": 7, "strengths": "a", "gaps": "b"}', 7],
    ['Sure!\n```json\n{"score": "8"}\n```', 8],
    ['{"score": 7.6}', 8],
    ['{"score": 0}', 1],
    ['{"score": 100}', 10],
    ['{"score": null}', null],
    ['{"score": "good"}', null],
    ["{broken}", null],
    ["I can't score this.", null],
  ])("%s", (raw, score) => expect(readFeedback(raw).score).toBe(score));
});

describe("time spent on an interview", () => {
  const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1) + minutes * 60_000).toISOString();
  it("adds up the steps in any order", () => {
    expect(activeSeconds([at(5), at(0), at(3)])).toBe(300);
  });
  it("doesn't count a night away", () => {
    expect(activeSeconds([at(0), at(2), at(900), at(901)])).toBe((2 + 30 + 1) * 60);
  });
  it("knows when nothing was answered", () => {
    expect(activeSeconds([])).toBeNull();
    expect(activeSeconds([at(0)])).toBeNull();
  });
});
