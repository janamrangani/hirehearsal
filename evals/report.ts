// evals/report.ts: turns the scores into evals/RESULTS.md.
import { agreement, alwaysAverage, likelyRange, sameOrder, type Agreement, type Pair } from "./metrics.ts";
import { transcript, type Sample } from "./data.ts";

const percent = (n: number) => `${Math.round(n * 100)}%`;
const one = (n: number) => n.toFixed(1);
const two = (n: number | null) => (n === null ? "n/a" : n.toFixed(2));
const signed = (n: number) => (n > 0 ? "+" : "") + one(n);

/** `ai` holds each answer's scores, one for each time the AI was asked. */
export function buildReport(samples: Sample[], human: Record<string, number>, ai: Record<string, number[]>, model: string, first: Record<string, number>) {
  // The newest round is the fair test. Earlier ones helped improve the prompt.
  const round = Math.max(...samples.map((s) => s.round));
  const rowsIn = (list: Sample[]) => list.flatMap((s) => s.answers.map((a) => ({ s, a, group: s.id, human: human[a.id], ai: ai[a.id][0], all: ai[a.id] })));
  const rows = rowsIn(samples.filter((s) => s.round === round));
  const earlier = rowsIn(samples.filter((s) => s.round < round));
  const before = earlier.length ? agreement(earlier) : null;
  const total = agreement(rows);
  const range = (m: (a: Agreement) => number | null, show: (n: number) => string) => likelyRange(rows, m).map(show).join(" to ");
  const line = (name: string, pairs: Pair[], a = agreement(pairs)) =>
    `| ${name} | ${pairs.length} | ${one(a.gap)} | ${percent(a.within1)} | ${signed(a.bias)} |`;
  const guess = alwaysAverage(rows);
  const runs = rows[0].all.length;
  const steady = rows.filter((r) => Math.max(...r.all) - Math.min(...r.all) <= 1).length / rows.length;
  const order = sameOrder(rows);
  const everyone = [...earlier, ...rows];
  const orderAll = sameOrder(everyone);
  const withFirst = (list: typeof rows) => agreement(list.map((r) => ({ ...r, ai: first[r.a.id] })));
  const top = everyone.filter((r) => r.human >= 9);
  const compare = (name: string, a: Agreement, b: Agreement) =>
    `| ${name} | ${percent(a.within1)}, gap ${one(a.gap)} | ${percent(b.within1)}, gap ${one(b.gap)} |`;
  const worst = rows.filter((r) => Math.abs(r.ai - r.human) >= 2).sort((a, b) => Math.abs(b.ai - b.human) - Math.abs(a.ai - a.human)).slice(0, 5);

  return `# How well the AI scores answers

One person scored ${rows.length} sample answers from 1 to 10 before seeing any AI score. Then \`${model}\` scored the same answers with the exact prompt the site uses.

| | AI | Giving everyone the average |
|---|---|---|
| Within 1 point of the person | **${percent(total.within1)}** (likely ${range((a) => a.within1, percent)}) | ${percent(guess.within1)} |
| Average gap | **${one(total.gap)} points** (likely ${range((a) => a.gap, one)}) | ${one(guess.gap)} points |
| Exactly the same | ${percent(total.same)} | ${percent(guess.same)} |
| Agreement beyond luck (weighted kappa) | ${two(total.kappa)} (likely ${range((a) => a.kappa, two)}) | ${two(guess.kappa)} |
| Of two answers to one question, picks the one the person preferred | **${order.right} of ${order.total}** | none |
| AI kinder (+) or stricter (-) | ${signed(total.bias)} points | |
${runs > 1 ? `\nAsked ${runs} times, the AI's scores for an answer stayed within 1 point of each other ${percent(steady)} of the time. The table uses the first score, as the site does.\n` : ""}
## What this says

- **It ranks answers well.** Over all ${everyone.length} answers it put two answers to the same question in the person's order ${orderAll.right} times out of ${orderAll.total}. This measure was added after seeing the results, and the answers were written to differ in quality, which makes it easier.
- **Its exact number is less reliable,** and it rarely gives top marks. The person gave ${top.length} answers a 9 or 10. The AI gave ${top.filter((r) => r.ai >= 9).length} of them a 9 or 10.
${before ? `
## Before and after adding a scoring scale

The first prompt never said what each score means, so a scale was added, using the ${earlier.length} earlier answers to try it out. The ${rows.length} fresh answers were written before that change and scored after it, so they are the fair test.

| Within 1 point, and average gap | First prompt | With the scale |
|---|---|---|
${compare(`${rows.length} fresh answers`, withFirst(rows), total)}
${compare(`${earlier.length} earlier answers`, withFirst(earlier), before)}
${compare(`All ${everyone.length}`, withFirst(everyone), agreement(everyone))}

The person also scored higher in the second round, so the two rounds can't be compared directly.
` : ""}
## By kind of question

| | Answers | Average gap | Within 1 point | Kinder or stricter |
|---|---|---|---|---|
${(["behavioral", "technical", "coding"] as const).map((t) => line(t[0].toUpperCase() + t.slice(1), rows.filter((r) => r.s.type === t))).join("\n")}

## Biggest disagreements

${worst.map((r) => `**${r.a.id}: person ${r.human}, AI ${r.ai}**\n\n~~~text\n${transcript(r.s.question, r.a.turns)}\n~~~`).join("\n\n") || "None. No score was 2 or more points apart."}

## What this doesn't show

- The answers were written by an AI for this check. Real answers will be messier.
- One person's scores are an opinion, not the truth. They also saw short notes on what a good answer covers, which the AI didn't.
- A disagreement isn't always the AI's mistake. Some of the answers contain errors that are easy to miss.
- ${new Set(rows.map((r) => r.group)).size} questions is a small set, so the likely ranges matter more than the exact numbers.
- If the prompt is changed to do better here, it needs new answers for a fair result.
`;
}
