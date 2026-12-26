import { describe, expect, it } from "vitest";
import { buildProgress, type ScoreRow } from "@/lib/progress";

const row = (session: number, score: number, type: ScoreRow["type"] = "technical"): ScoreRow => ({
  score, type, session_id: `s${session}`, company: "Stripe", role: "Engineer",
  started_at: new Date(Date.UTC(2026, 0, session)).toISOString(),
});

describe("progress charts", () => {
  it("handles someone with no scores", () => {
    const { interviews, types, weakest } = buildProgress([]);
    expect(interviews).toEqual([]);
    expect(types.every((t) => t.average === null && t.count === 0)).toBe(true);
    expect(weakest).toBeNull();
  });

  it("averages each interview and puts the oldest first", () => {
    const { interviews } = buildProgress([row(2, 9), row(1, 4), row(1, 7)]);
    expect(interviews.map((i) => [i.id, i.score])).toEqual([["s1", 6], ["s2", 9]]);
  });

  it("keeps the latest 12 interviews", () => {
    const { interviews } = buildProgress(Array.from({ length: 15 }, (_, i) => row(i + 1, 5)));
    expect(interviews).toHaveLength(12);
    expect(interviews[0].id).toBe("s4");
  });

  it("names a weak spot only when there is enough to go on", () => {
    const strong = [row(1, 8, "behavioral"), row(1, 8, "behavioral")];
    expect(buildProgress([...strong, row(1, 4, "coding"), row(1, 5, "coding")]).weakest).toBe("coding");
    expect(buildProgress([...strong, row(1, 4, "coding")]).weakest).toBeNull();
    expect(buildProgress([...strong, row(1, 8, "coding"), row(1, 7.8, "coding")]).weakest).toBeNull();
  });
});
