// lib/memory.ts: remembers weak answers, and finds the ones worth practicing for a new job.
// Weak answers and jobs are both turned into lists of numbers that capture their meaning
// (embeddings), so "Postgres query tuning" can match "make our database faster".
import { embed } from "./ai.ts";
import type { QuestionType } from "./prompts.ts";
import type { getSupabaseServerClient } from "./supabase.ts";

/** Scores up to this count as weak. */
const WEAK_SCORE = 6;

/** How close in meaning a weak spot must be to the job, from 0 to 1. Measured in evals/memory.mts. */
export const CLOSENESS = 0.28;

export type WeakSpot = { id: string; question: string; gaps: string; company: string };

export const weakSpotText = (question: string, gaps: string) => `${question}\nWhat was missing: ${gaps}`;
export const jobText = (role: string, company: string, job?: string | null) =>
  job ? `${role}\n${job}` : `The skills needed to work as a ${role} at ${company}`;

/** The memory is a bonus, so when it fails the interview goes on without it. */
async function orCarryOn<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (err) {
    console.error("weak-spot memory:", err);
    return null;
  }
}

export const rememberWeakSpot = (
  supabase: ReturnType<typeof getSupabaseServerClient>,
  answer: { userId: string; questionId: string; question: string; score: number | null; gaps: string | null }
) =>
  orCarryOn(async () => {
    if (answer.score === null || answer.score > WEAK_SCORE || !answer.gaps) return;
    const { error } = await supabase.from("weak_spots").insert({
      user_id: answer.userId,
      question_id: answer.questionId,
      gaps_text: answer.gaps,
      embedding: JSON.stringify(await embed(weakSpotText(answer.question, answer.gaps))),
    });
    // 23505: this answer was scored before, and is remembered already.
    if (error && error.code !== "23505") throw error;
  });

/** The weak spot that fits this job best, or null when none is close enough. */
export const findWeakSpot = (
  supabase: ReturnType<typeof getSupabaseServerClient>,
  interview: { userId: string; sessionId: string; type: QuestionType; role: string; company: string; job?: string | null }
) =>
  orCarryOn(async (): Promise<WeakSpot | null> => {
    const { count, error: countError } = await supabase
      .from("weak_spots")
      .select("id", { count: "exact", head: true })
      .eq("user_id", interview.userId);
    if (countError) throw countError;
    if (!count) return null;

    const { data, error } = await supabase.rpc("match_weak_spots", {
      p_user: interview.userId,
      p_type: interview.type,
      p_session: interview.sessionId,
      p_job: JSON.stringify(await embed(jobText(interview.role, interview.company, interview.job))),
      p_closeness: CLOSENESS,
    });
    if (error) throw error;
    return data?.[0] ?? null;
  });

/** Each weak spot comes back once. Another weak answer is remembered as a new one. */
export const markAskedAgain = (supabase: ReturnType<typeof getSupabaseServerClient>, id: string) =>
  orCarryOn(async () => {
    const { error } = await supabase.from("weak_spots").update({ asked_again_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
  });
