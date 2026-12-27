// lib/feedback.ts: reads the AI's scoring reply. Used by the site and by the scoring check in evals/.

export type Feedback = { score: number | null; strengths: string | null; gaps: string | null };

const text = (value: unknown) => (typeof value === "string" ? value : null);

export function readFeedback(raw: string): Feedback {
  // The AI sometimes wraps its JSON in other text.
  for (const candidate of [raw.trim(), raw.match(/\{[\s\S]*\}/)?.[0]]) {
    if (!candidate) continue;
    try {
      const { score, strengths, gaps } = JSON.parse(candidate);
      const n = score === null || score === "" ? NaN : Number(score);
      return {
        score: Number.isFinite(n) ? Math.min(10, Math.max(1, Math.round(n))) : null,
        strengths: text(strengths),
        gaps: text(gaps),
      };
    } catch {}
  }
  return { score: null, strengths: "", gaps: raw };
}
