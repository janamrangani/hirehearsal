// evals/metrics.ts: how closely two sets of 1 to 10 scores agree.

export type Pair = { group: string; human: number; ai: number };
export type Agreement = {
  /** Average gap in points. 0 is perfect. */
  gap: number;
  /** Share of answers scored the same, or within 1 point. */
  same: number;
  within1: number;
  /** Above 0, the AI is kinder than the person. */
  bias: number;
  /**
   * Quadratic weighted kappa: agreement beyond what luck would give.
   * 1 is perfect, 0 is luck. Null when every score is identical.
   */
  kappa: number | null;
};

const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;

export function agreement(pairs: Pair[]): Agreement {
  if (!pairs.length) throw new Error("No scores to compare.");
  const gaps = pairs.map((p) => p.ai - p.human);

  // Squared gaps as they are, against squared gaps if the same scores were shuffled.
  const actual = mean(gaps.map((g) => g * g));
  const shuffled = mean(pairs.flatMap((a) => pairs.map((b) => (a.ai - b.human) ** 2)));

  return {
    gap: mean(gaps.map(Math.abs)),
    same: mean(gaps.map((g) => +(g === 0))),
    within1: mean(gaps.map((g) => +(Math.abs(g) <= 1))),
    bias: mean(gaps),
    kappa: shuffled === 0 ? null : 1 - actual / shuffled,
  };
}

/**
 * Takes every two answers to the same question that the person scored differently,
 * and counts how often the AI put the same one higher. A tie isn't right.
 */
export function sameOrder(pairs: Pair[]): { right: number; total: number } {
  let right = 0;
  let total = 0;
  pairs.forEach((a, i) => {
    for (const b of pairs.slice(i + 1)) {
      if (a.group !== b.group || a.human === b.human) continue;
      total++;
      if ((a.human - b.human) * (a.ai - b.ai) > 0) right++;
    }
  });
  return { right, total };
}

/** What you'd get by giving every answer the person's average score. */
export function alwaysAverage(pairs: Pair[]): Agreement {
  const average = Math.round(mean(pairs.map((p) => p.human)));
  return agreement(pairs.map((p) => ({ ...p, ai: average })));
}

/**
 * The range a number would likely fall in with other questions (95%).
 * Redraws whole questions, because answers to the same one aren't independent.
 */
export function likelyRange(pairs: Pair[], measure: (a: Agreement) => number | null, rounds = 2000): [number, number] {
  const groups = [...new Set(pairs.map((p) => p.group))].map((g) => pairs.filter((p) => p.group === g));
  // A fixed sequence, so the same scores always give the same report.
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  const results: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const value = measure(agreement(groups.flatMap(() => groups[Math.floor(random() * groups.length)])));
    if (value !== null) results.push(value);
  }
  results.sort((a, b) => a - b);
  const at = (share: number) => results[Math.min(results.length - 1, Math.floor(share * results.length))];
  return [at(0.025), at(0.975)];
}
