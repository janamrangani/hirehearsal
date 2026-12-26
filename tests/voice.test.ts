import { describe, expect, it } from "vitest";
import { saidTheLine } from "@/lib/ai";

describe("checking Ash read the right words", () => {
  const line = "Tell me about a time you had to fix a slow database query under pressure.";
  it("ignores capitals and punctuation", () => {
    expect(saidTheLine("tell me about a time you had to fix a slow database query, under pressure", line)).toBe(true);
  });
  it("allows a small slip", () => {
    expect(saidTheLine(line.replace("a slow", "the slow"), line)).toBe(true);
  });
  it("catches Ash answering instead of reading", () => {
    expect(saidTheLine("Sure! One time I added an index and it became much faster.", line)).toBe(false);
    expect(saidTheLine("", line)).toBe(false);
  });
});
