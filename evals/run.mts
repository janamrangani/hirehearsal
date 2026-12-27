// npm run eval compares the AI's scores with the person's and writes RESULTS.md.
// Add "-- 3" to ask the AI 3 times and see how steady it is. Replies are kept, so running again is free.
import { createHash } from "node:crypto";
import { askAI, TEXT_MODEL } from "../lib/ai.ts";
import { readFeedback } from "../lib/feedback.ts";
import { buildFeedbackPrompt } from "../lib/prompts.ts";
import { answersIn, FILES, read, samples, save, transcript } from "./data.ts";
import { buildReport } from "./report.ts";

type Saved = { prompt: string; scores: number[] };

const runs = Number(process.argv[2] ?? 1);
if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new Error("Ask the AI 1 to 5 times.");

const human = read<number>(FILES.human);
// The AI only scores rounds the person has finished, so its scores can't influence theirs.
const rounds = [...new Set(samples.map((s) => s.round))].filter((round) => {
  const answers = answersIn(samples.filter((s) => s.round === round));
  const left = answers.filter((a) => !(a.id in human)).length;
  if (left) console.log(`Round ${round}: skipped, because ${left} of ${answers.length} answers need a person's score (npm run eval:score).`);
  return !left;
});
if (!rounds.length) process.exit(1);
const ready = samples.filter((s) => rounds.includes(s.round));

const saved = read<Saved>(FILES.ai);
let asked = 0;

async function score(id: string, prompt: string) {
  // A changed prompt or model makes the old replies useless.
  const key = createHash("sha256").update(`${TEXT_MODEL}\n${prompt}`).digest("hex").slice(0, 16);
  if (saved[id]?.prompt !== key) saved[id] = { prompt: key, scores: [] };
  while (saved[id].scores.length < runs) {
    asked++;
    const { score } = readFeedback(await askAI(prompt, { maxTokens: 400 }));
    if (score === null) throw new Error(`The AI gave no score for ${id}. Run this again to carry on.`);
    saved[id].scores.push(score);
    save(FILES.ai, saved);
  }
}

for (const s of ready) {
  await Promise.all(s.answers.map((a) =>
    score(a.id, buildFeedbackPrompt({ name: s.company, interview_style_notes: "" }, s.type, s.question, transcript(s.question, a.turns)))
  ));
}

const ai = Object.fromEntries(Object.entries(saved).map(([id, x]) => [id, x.scores.slice(0, runs)]));
save(FILES.results, buildReport(ready, human, ai, TEXT_MODEL, read<number>(FILES.first)));
console.log(`Asked the AI ${asked} times. The results are in ${FILES.results}`);
