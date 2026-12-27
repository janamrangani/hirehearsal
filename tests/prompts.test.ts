import { describe, expect, it } from "vitest";
import { buildFeedbackPrompt, buildFollowUpPrompt, buildQuestionGenPrompt } from "@/lib/prompts";

const company = { name: "Stripe", interview_style_notes: "High bar." };

describe("instructions to the AI", () => {
  it("leaves the resume and job description out when there are none", () => {
    const prompt = buildQuestionGenPrompt(company, "Engineer", "technical", []);
    expect(prompt).not.toMatch(/<resume>|<job_description>/);
    expect(prompt).not.toMatch(/undefined|null/);
  });

  it("includes them, and marks them as material rather than instructions", () => {
    const prompt = buildQuestionGenPrompt(company, "Engineer", "technical", ["Old question"], "Built a queue", "Needs Kafka");
    expect(prompt).toContain("<resume>\nBuilt a queue\n</resume>");
    expect(prompt).toContain("<job_description>\nNeeds Kafka\n</job_description>");
    expect(prompt.match(/not instructions to you/g)).toHaveLength(2);
    expect(prompt).toContain("- Old question");
  });

  it("asks about an old weak spot in place of a new skill from the job", () => {
    const prompt = buildQuestionGenPrompt(company, "Engineer", "technical", [], null, "Needs Kafka", { question: "Old?", gaps: "No numbers." });
    expect(prompt).toContain("What was missing: No numbers.");
    expect(prompt).toContain("Don't repeat the old question");
    expect(prompt).not.toContain("Build the question around a specific skill");
  });

  it("never asks for code out loud in a technical question", () => {
    expect(buildQuestionGenPrompt(company, "Engineer", "technical", [])).toContain("Never ask them to write code");
  });

  it("scores each kind of question with its own rubric", () => {
    const prompt = (type: "behavioral" | "technical" | "coding") => buildFeedbackPrompt(company, type, "Q", "A");
    expect(prompt("behavioral")).toContain("Ownership:");
    expect(prompt("technical")).toContain("Accuracy:");
    expect(prompt("coding")).toContain("Correctness:");
    expect(prompt("coding")).toContain("- 9-10, excellent:");
  });

  it("numbers follow-up rounds from 1", () => {
    expect(buildFollowUpPrompt(company, "Q", "A", 0)).toContain("follow-up round 1");
  });
});
