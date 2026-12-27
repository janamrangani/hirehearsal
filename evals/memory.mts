// npm run eval:memory checks that the weak-spot memory picks the right thing to practice for a job.
// It runs the real search (match_weak_spots) on an in-memory database and writes MEMORY.md.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { embed } from "../lib/ai.ts";
import { CLOSENESS, jobText, weakSpotText } from "../lib/memory.ts";
import { createDatabase } from "../tests/helpers/database.ts";

type Job = { set: "tune" | "test"; role: string; job: string; fits: string[] };
type Found = { id: string; closeness: number };
const { weakSpots, jobs }: { weakSpots: { id: string; question: string; gaps: string }[]; jobs: Job[] } =
  JSON.parse(readFileSync(new URL("./memory-samples.json", import.meta.url), "utf8"));

// Embeddings are kept on this computer, so running again is free.
const folder = new URL("./.cache/", import.meta.url);
mkdirSync(folder, { recursive: true });
let asked = 0;
async function meaning(text: string) {
  const file = new URL(createHash("sha256").update(text).digest("hex").slice(0, 24) + ".json", folder);
  if (!existsSync(file)) {
    asked++;
    writeFileSync(file, JSON.stringify(await embed(text)));
  }
  return readFileSync(file, "utf8");
}

const db = await createDatabase();
const user = await db.addUser("pack");
const names = new Map<string, string>();
for (const spot of weakSpots) {
  const question = await db.addQuestion(await db.addInterview(user));
  const { id } = await db.one<{ id: string }>(
    "insert into weak_spots (user_id, question_id, gaps_text, embedding) values ($1, $2, $3, $4) returning id",
    [user, question, spot.gaps, await meaning(weakSpotText(spot.question, spot.gaps))]
  );
  names.set(id, spot.id);
}
const now = await db.addInterview(user);

/** Every weak spot, closest first. */
async function search(job: Job): Promise<Found[]> {
  const { rows } = await db.pg.query<Found>("select id, closeness from match_weak_spots($1, 'technical', $2, $3, -1, 100)", [
    user, now, await meaning(jobText(job.role, "", job.job)),
  ]);
  return rows.map((r) => ({ id: names.get(r.id)!, closeness: r.closeness }));
}

// The simple rival: count the words they share, giving rare words more weight.
const wordsIn = (text: string) => new Set(text.toLowerCase().match(/[a-z]{3,}/g));
const bags = weakSpots.map((s) => ({ id: s.id, words: wordsIn(`${s.question} ${s.gaps}`) }));
const weight = (word: string) => Math.log(bags.length / Math.max(1, bags.filter((b) => b.words.has(word)).length));
const byWords = (job: Job) => {
  const wanted = wordsIn(`${job.role} ${job.job}`);
  return bags
    .map((b) => ({ id: b.id, score: [...b.words].filter((w) => wanted.has(w)).reduce((sum, w) => sum + weight(w), 0) }))
    .sort((a, b) => b.score - a.score)[0].id;
};

const results = await Promise.all(jobs.map(async (job) => ({ job, found: await search(job), words: byWords(job) })));
const pick = (r: (typeof results)[number], closeness = CLOSENESS) => (r.found[0].closeness >= closeness ? r.found[0].id : null);
const right = (r: (typeof results)[number], closeness?: number) => {
  const id = pick(r, closeness);
  return r.job.fits.length ? id !== null && r.job.fits.includes(id) : id === null;
};

const tune = results.filter((r) => r.job.set === "tune");
console.log("Jobs for choosing the cutoff:");
for (const r of tune) console.log(` ${r.job.role}: ${r.found.slice(0, 3).map((f) => `${f.id} ${f.closeness.toFixed(2)}`).join(", ")}${r.job.fits.length ? "" : "  (nothing fits)"}`);
for (let c = 0.1; c < 0.5; c += 0.05) console.log(` cutoff ${c.toFixed(2)}: ${tune.filter((r) => right(r, c)).length} of ${tune.length}`);

if (process.argv[2] === "test") {
  const test = results.filter((r) => r.job.set === "test");
  const related = test.filter((r) => r.job.fits.length);
  const unrelated = test.filter((r) => !r.job.fits.length);
  const count = (list: typeof results, ok: (r: (typeof results)[number]) => boolean) => `${list.filter(ok).length} of ${list.length}`;
  const luck = related.reduce((sum, r) => sum + r.job.fits.length / weakSpots.length, 0);

  writeFileSync(new URL("./MEMORY.md", import.meta.url), `# Does Ash come back to the right weak spot?

A made-up user has ${weakSpots.length} weak spots, from databases to finance. For each job, the memory should pick one the job really needs, or stay quiet when none fits. The cutoff (${CLOSENESS}) was chosen on ${tune.length} other jobs before these ${test.length} were run.

| | Memory (embeddings) | Matching words | Picking at random |
|---|---|---|---|
| Picks a weak spot that fits the job | **${count(related, (r) => right(r))}** | ${count(related, (r) => r.job.fits.includes(r.words))} | about ${luck.toFixed(1)} of ${related.length} |
| Stays quiet for an unrelated job | **${count(unrelated, (r) => right(r))}** | not tested | never |

## Every job

| Job | Closest weak spots | Should be one of | Right? |
|---|---|---|---|
${test.map((r) => `| ${r.job.role} | ${r.found.slice(0, 3).map((f) => `${f.id} (${f.closeness.toFixed(2)})`).join(", ")} | ${r.job.fits.join(", ") || "none"} | ${right(r) ? "yes" : `**no**${pick(r) === null ? ", stayed quiet" : ""}`} |`).join("\n")}

## What this doesn't show

- The weak spots, the jobs and the right picks were all written by an AI. Real ones will be messier.
- ${test.length} jobs is a small set.
- It checks which weak spot is found, not how good the new question is.
- Most people have only a few weak spots, where a simpler search would do nearly as well.
`);
  console.log("Results are in evals/MEMORY.md");
}
console.log(`Asked OpenAI for ${asked} embeddings.`);
process.exit(0);
