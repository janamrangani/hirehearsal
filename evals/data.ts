// evals/data.ts: the files the scoring check reads and writes.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { QuestionType } from "../lib/prompts.ts";

export type Sample = {
  id: string;
  /** Round 1 was used to improve the scoring prompt. Later rounds are fresh, to test it fairly. */
  round: number;
  type: QuestionType;
  company: string;
  role: string;
  question: string;
  /** Points a good answer covers. Shown to the person scoring, never to the AI. */
  lookFor: string[];
  /** An answer, or an answer, a follow-up question and its answer. */
  answers: { id: string; turns: string[] }[];
};

const here = fileURLToPath(new URL(".", import.meta.url));
// Tests and trial runs write somewhere else.
const output = process.env.EVAL_DIR ?? here;

export const samples: Sample[] = JSON.parse(readFileSync(join(here, "samples.json"), "utf8"));
export const answersIn = (list: Sample[]) => list.flatMap((s) => s.answers);

export const FILES = {
  human: join(output, "human-scores.json"),
  ai: join(output, "ai-scores.json"),
  /** What the AI gave with the prompt the site had before the scoring scale was added. */
  first: join(here, "ai-scores-first-prompt.json"),
  results: join(output, "RESULTS.md"),
};

export const read = <T>(file: string): Record<string, T> =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

/** Swaps the file in one step, so stopping halfway can't damage it. */
export function save(file: string, content: unknown) {
  writeFileSync(`${file}.tmp`, typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n");
  renameSync(`${file}.tmp`, file);
}

/** The same wording the interview page sends. */
export const transcript = (question: string, turns: string[]) =>
  [question, ...turns].map((t, i) => `${i % 2 ? "Candidate" : "Interviewer"}: ${t}`).join("\n");
