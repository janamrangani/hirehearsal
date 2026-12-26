import { describe, expect, it } from "vitest";
import { countWords, readSpeaking, speakingNotes } from "@/lib/speaking";

describe("speaking feedback", () => {
  it("works out words per minute", () => {
    expect(speakingNotes({ seconds: 60, words: 140 }, "", false)).toEqual({ pace: 140, tips: ["Good length and pace."] });
  });

  it("doesn't judge the pace of a few words", () => {
    expect(speakingNotes({ seconds: 5, words: 12 }, "", true)).toEqual({ pace: null, tips: [] });
  });

  it.each([
    ["short", { seconds: 20, words: 45 }, false, "That was short"],
    ["long", { seconds: 200, words: 450 }, false, "That was long"],
    ["long for a follow-up", { seconds: 100, words: 230 }, true, "long for a follow-up"],
    ["fast", { seconds: 60, words: 190 }, false, "You spoke fast"],
    ["slow", { seconds: 60, words: 80 }, false, "You spoke slowly"],
  ])("notices an answer that is %s", (_, speaking, isFollowUp, tip) => {
    expect(speakingNotes(speaking, "", isFollowUp).tips.join(" ")).toContain(tip);
  });

  it("points out a repeated habit, but only from the third time", () => {
    const speaking = { seconds: 60, words: 140 };
    expect(speakingNotes(speaking, "Basically yes. Basically no.", false).tips.join()).not.toContain("basically");
    expect(speakingNotes(speaking, "Basically a, basically b, BASICALLY c.", false).tips).toContain('You said "basically" 3 times.');
  });

  it("counts words", () => {
    expect(countWords("  two   words ")).toBe(2);
    expect(countWords("")).toBe(0);
  });

  it("rejects numbers that can't be right", () => {
    expect(readSpeaking({ seconds: 60, words: 140 })).toEqual({ seconds: 60, words: 140 });
    for (const bad of [null, "x", {}, { seconds: 0, words: 5 }, { seconds: 1.5, words: 5 }, { seconds: 4000, words: 5 }, { seconds: "60", words: 5 }]) {
      expect(readSpeaking(bad)).toBeNull();
    }
  });
});
