// lib/duration.ts: how long someone really spent on an interview.

// Longer than this without doing anything means they walked away.
const LONGEST_STEP = 30 * 60;

/** Adds up the time between steps (first question, each answer, each score), in seconds. */
export function activeSeconds(times: string[]): number | null {
  const steps = times.map((t) => Date.parse(t) / 1000).sort((a, b) => a - b);
  if (steps.length < 2) return null;
  const total = steps.slice(1).reduce((sum, t, i) => sum + Math.min(t - steps[i], LONGEST_STEP), 0);
  return Math.round(total);
}
