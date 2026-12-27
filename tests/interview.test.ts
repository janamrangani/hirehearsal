// Runs the real server code on a real database. Only the AI is pretend.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabase, type Database } from "./helpers/database";
import { get, post } from "./helpers/request";

const askAI = vi.hoisted(() => vi.fn<(prompt: string) => Promise<string>>());
const embed = vi.hoisted(() => vi.fn<(text: string) => Promise<number[]>>());
let db: Database;
vi.mock("@/lib/ai", () => ({ askAI, embed }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => db.client() }));

import { POST as openInterview } from "@/app/api/sessions/route";
import { POST as deleteInterview } from "@/app/api/sessions/delete/route";
import { POST as finishInterview } from "@/app/api/sessions/complete/route";
import { POST as askQuestion } from "@/app/api/generate-question/route";
import { POST as answerQuestion } from "@/app/api/follow-up/route";
import { POST as scoreAnswer } from "@/app/api/feedback/route";
import { GET as review } from "@/app/api/review/route";

// A pretend sense of meaning: texts are close when they share these topics.
const TOPICS = ["database", "design", "sales"];
const meaning = (text: string) => {
  const list = Array<number>(512).fill(0);
  TOPICS.forEach((topic, i) => { list[i] = text.toLowerCase().includes(topic) ? 1 : 0; });
  list[511] = 0.1;
  return list;
};

const GOOD_FEEDBACK = '{"score": 7, "strengths": "Clear.", "gaps": "Add numbers."}';

beforeAll(async () => { db = await createDatabase(); });
beforeEach(() => {
  askAI.mockReset().mockResolvedValue("How would you design a queue?");
  embed.mockReset().mockImplementation(async (text) => meaning(text));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const open = (user: string, extra = {}) =>
  openInterview(post({ companyId: db.companyId, role: "Engineer", accessToken: user, ...extra }));
const ask = (user: string, sessionId: string, extra = {}) =>
  askQuestion(post({ sessionId, companyId: db.companyId, role: "Engineer", type: "technical", previousQuestions: [], ...extra }, user));
const used = (user: string) => db.count("interview_usage", "user_id = $1", [user]);

/** Opens an interview and gets its first question. */
async function start(user: string) {
  const { session } = await (await open(user)).json();
  const response = await ask(user, session.id);
  return { id: session.id as string, response };
}

describe("interview limits", () => {
  it.each([["free", 2], ["pack", 5]] as const)("%s plan stops after %i", async (plan, limit) => {
    const user = await db.addUser(plan);
    for (let i = 0; i < limit; i++) expect((await start(user)).response.status).toBe(200);
    const refused = await open(user);
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe(`${plan}_cap_reached`);
  });

  it("never stops an admin", async () => {
    const user = await db.addUser("admin");
    for (let i = 0; i < 7; i++) expect((await start(user)).response.status).toBe(200);
  });

  it("doesn't count an interview when the AI is down", async () => {
    const user = await db.addUser();
    askAI.mockRejectedValue(new Error("no credit"));
    expect((await start(user)).response.status).toBe(500);
    expect(await used(user)).toBe(0);
  });

  it("still counts an interview that was deleted", async () => {
    const user = await db.addUser();
    for (let i = 0; i < 2; i++) {
      const { id } = await start(user);
      expect((await deleteInterview(post({ sessionId: id, accessToken: user }))).status).toBe(200);
    }
    expect(await db.count("sessions", "user_id = $1", [user])).toBe(0);
    expect((await open(user)).status).toBe(403);
  });

  it("holds when many interviews start at the same moment", async () => {
    const user = await db.addUser();
    const ids = await Promise.all(Array.from({ length: 7 }, async () => (await (await open(user)).json()).session.id));
    // The AI answers nobody until every request has passed the first check.
    let release = () => {};
    const everyone = new Promise<void>((resolve) => { release = resolve; });
    askAI.mockImplementation(async () => {
      if (askAI.mock.calls.length === 7) release();
      await everyone;
      return "How would you design a queue?";
    });
    const statuses = (await Promise.all(ids.map((id) => ask(user, id)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(2);
    expect(statuses.filter((s) => s === 403)).toHaveLength(5);
    expect(await db.count("questions", "session_id = any($1)", [ids])).toBe(2);
  });

  it("lets the last allowed interview carry on", async () => {
    const user = await db.addUser();
    await start(user);
    const { id } = await start(user);
    expect((await ask(user, id, { previousQuestions: ["one"] })).status).toBe(200);
  });

  it("lets an interview finish after the pack runs out, but not a new one start", async () => {
    const user = await db.addUser("pack");
    const { id } = await start(user);
    await db.pg.query("update profiles set pack_expires_at = now() - interval '1 minute' where id = $1", [user]);
    expect((await ask(user, id)).status).toBe(200);
    expect((await (await open(user)).json()).error).toBe("pack_expired");
  });

  it("gives a free user new interviews next month", async () => {
    const user = await db.addUser();
    await start(user);
    await start(user);
    await db.pg.query("update interview_usage set started_at = started_at - interval '32 days' where user_id = $1", [user]);
    expect((await open(user)).status).toBe(200);
  });

  it("ends an interview at 10 questions", async () => {
    const user = await db.addUser("pack");
    const id = await db.addInterview(user);
    for (let i = 1; i <= 9; i++) await db.addQuestion(id, i);
    expect((await (await ask(user, id)).json()).isLast).toBe(true);
    expect((await ask(user, id)).status).toBe(403);
  });
});

describe("finishing an interview", () => {
  it("saves the time spent, not the time it was left open", async () => {
    const user = await db.addUser();
    const id = await db.addInterview(user);
    const question = await db.addQuestion(id);
    await db.pg.query("update sessions set started_at = now() - interval '1 day' where id = $1", [id]);
    await db.pg.query("update interview_usage set started_at = now() - interval '3 minutes' where session_id = $1", [id]);
    await db.pg.query("insert into answers (question_id, user_answer_text) values ($1, 'x')", [question]);
    expect((await finishInterview(post({ sessionId: id, accessToken: user }))).status).toBe(200);
    const saved = await db.one<any>("select status, question_count, duration_seconds from sessions where id = $1", [id]);
    expect(saved).toMatchObject({ status: "completed", question_count: 1 });
    expect(saved.duration_seconds).toBeGreaterThanOrEqual(179);
    expect(saved.duration_seconds).toBeLessThan(200);
  });
});

describe("other people's interviews", () => {
  it("can't be used, scored or read", async () => {
    const owner = await db.addUser("pack");
    const stranger = await db.addUser("admin");
    const { id } = await start(owner);
    const questionId = (await db.one<{ id: string }>("select id from questions where session_id = $1", [id])).id;

    expect((await ask(stranger, id)).status).toBe(404);
    expect((await answerQuestion(post({ sessionId: id, questionId, userAnswer: "x", followUpCount: 0 }, stranger))).status).toBe(404);
    expect((await scoreAnswer(post({ sessionId: id, questionId, type: "technical" }, stranger))).status).toBe(404);
    expect((await review(get(`sessionId=${id}`, stranger))).status).toBe(404);
    expect((await finishInterview(post({ sessionId: id, accessToken: stranger }))).status).toBe(404);
    await deleteInterview(post({ sessionId: id, accessToken: stranger }));
    expect(await db.count("sessions", "id = $1", [id])).toBe(1);
  });

  it("need a sign-in", async () => {
    const id = await db.addInterview(await db.addUser());
    expect((await askQuestion(post({ sessionId: id, type: "technical" }))).status).toBe(401);
    expect((await review(get(`sessionId=${id}`, "made-up"))).status).toBe(401);
    expect((await openInterview(post({ companyId: db.companyId, role: "Engineer", accessToken: "made-up" }))).status).toBe(401);
  });
});

describe("paid features", () => {
  it("keeps job descriptions for the pack", async () => {
    expect((await open(await db.addUser(), { jobDescription: "Kafka" })).status).toBe(403);
    expect((await open(await db.addUser("pack"), { jobDescription: "Kafka" })).status).toBe(200);
    expect((await open(await db.addUser("pack"), { jobDescription: "x".repeat(10_001) })).status).toBe(400);
  });

  async function questionFor(plan: "free" | "pack") {
    const user = await db.addUser(plan);
    const sessionId = await db.addInterview(user);
    const questionId = await db.addQuestion(sessionId);
    const base = { sessionId, questionId, companyId: db.companyId };
    return {
      user, sessionId, questionId,
      answer: (followUpCount: number, speaking?: unknown) =>
        answerQuestion(post({ ...base, originalQuestion: "Q", userAnswer: "My answer", followUpCount, speaking }, user)),
      score: () => scoreAnswer(post({ ...base, type: "technical", question: "Q", answerExchange: "A" }, user)),
    };
  }

  it("asks pack users up to 2 follow-ups and saves everything", async () => {
    const { answer, questionId, sessionId, user } = await questionFor("pack");
    askAI.mockResolvedValue("What was the result?");
    expect((await (await answer(0, { seconds: 60, words: 140 })).json()).followUp).toBe("What was the result?");
    expect((await (await answer(1)).json()).followUp).toBe("What was the result?");
    expect((await (await answer(2)).json()).followUp).toBeNull();
    expect(askAI).toHaveBeenCalledTimes(2);

    const saved = await (await review(get(`sessionId=${sessionId}`, user))).json();
    expect(saved.session.companies.name).toBe("Stripe");
    expect(saved.answers.map((a: any) => a.follow_up_question)).toEqual(["What was the result?", "What was the result?", null]);
    expect(saved.answers[0]).toMatchObject({ spoken_seconds: 60, spoken_words: 140 });
    expect((await db.one<any>("select follow_up_count n from questions where id = $1", [questionId])).n).toBe(2);
  });

  it("doesn't follow up a strong answer", async () => {
    const { answer } = await questionFor("pack");
    askAI.mockResolvedValue("NO_FOLLOWUP_NEEDED");
    expect((await (await answer(0)).json()).followUp).toBeNull();
  });

  it("saves a free user's answer without paying for a follow-up", async () => {
    const { answer, questionId } = await questionFor("free");
    expect((await (await answer(0)).json()).followUp).toBeNull();
    expect(askAI).not.toHaveBeenCalled();
    expect(await db.count("answers", "question_id = $1", [questionId])).toBe(1);
  });

  it("shows written feedback to pack users and only the score to free users", async () => {
    askAI.mockResolvedValue(GOOD_FEEDBACK);
    const pack = await questionFor("pack");
    expect((await (await pack.score()).json()).feedback).toMatchObject({ score: 7, strengths_text: "Clear.", gaps_text: "Add numbers." });

    const free = await questionFor("free");
    const hidden = { score: 7, strengths_text: null, gaps_text: null };
    expect((await (await free.score()).json()).feedback).toMatchObject(hidden);
    expect((await (await review(get(`sessionId=${free.sessionId}`, free.user))).json()).feedback[0]).toMatchObject(hidden);
  });

  it("reads a score the AI wrapped in extra text", async () => {
    askAI.mockResolvedValue("Here you go:\n```json\n" + GOOD_FEEDBACK + "\n```");
    const { score } = await questionFor("pack");
    expect((await (await score()).json()).feedback.score).toBe(7);
  });
});

describe("weak-spot memory", () => {
  /** An interview with one answer the AI scored. */
  async function answered(user: string, gaps: string, score = 4, type = "technical") {
    const sessionId = await db.addInterview(user);
    const questionId = await db.addQuestion(sessionId);
    await db.pg.query("update questions set type = $2 where id = $1", [questionId, type]);
    askAI.mockResolvedValue(JSON.stringify({ score, strengths: "Fine.", gaps }));
    const response = await scoreAnswer(post({ sessionId, questionId, companyId: db.companyId, type, question: "Old question?", answerExchange: "A" }, user));
    expect(response.status).toBe(200);
    askAI.mockResolvedValue("A new question?");
    return { sessionId, questionId };
  }
  const remembered = (user: string) => db.count("weak_spots", "user_id = $1", [user]);

  /** The second question of a new interview, which is when Ash comes back to something. */
  async function secondQuestion(user: string, job: string, type = "technical") {
    const { session } = await (await open(user, { jobDescription: job })).json();
    const first = await (await ask(user, session.id, { type })).json();
    expect(first.comesBackTo).toBeNull();
    askAI.mockClear();
    const response = await ask(user, session.id, { type, previousQuestions: ["one"] });
    expect(response.status).toBe(200);
    return { ...(await response.json()), prompt: askAI.mock.calls[0][0] };
  }

  it("remembers weak answers and not strong ones", async () => {
    const user = await db.addUser("pack");
    await answered(user, "Explain database locks.", 6);
    await answered(user, "Nothing much.", 7);
    expect(await remembered(user)).toBe(1);
  });

  it("comes back to the weak spot that fits the job, once", async () => {
    const user = await db.addUser("pack");
    await answered(user, "Explain sales targets.");
    await answered(user, "Explain database locks.");
    await answered(user, "Explain design choices.");

    const again = await secondQuestion(user, "You will run our database.");
    expect(again.comesBackTo).toBe("Stripe");
    expect(again.prompt).toContain("What was missing: Explain database locks.");
    expect(again.prompt).not.toContain("sales targets");

    const later = await secondQuestion(user, "You will run our database.");
    expect(later.comesBackTo).toBeNull();
    expect(later.prompt).not.toContain("<weak_answer>");
  });

  it("stays quiet when nothing fits the job or the type of question", async () => {
    const user = await db.addUser("pack");
    await answered(user, "Explain database locks.");
    expect((await secondQuestion(user, "You will lead sales.")).comesBackTo).toBeNull();
    expect((await secondQuestion(user, "You will run our database.", "behavioral")).comesBackTo).toBeNull();
  });

  it("never uses someone else's weak spots, or ones from the same interview", async () => {
    await answered(await db.addUser("pack"), "Explain database locks.");
    const user = await db.addUser("pack");
    const { sessionId } = await answered(user, "Explain database locks.");
    await db.pg.query("update sessions set job_description = 'Run our database' where id = $1", [sessionId]);
    expect((await (await ask(user, sessionId)).json()).comesBackTo).toBeNull();
  });

  it("is part of the pack", async () => {
    const user = await db.addUser();
    await answered(user, "Explain database locks.");
    const id = await db.addInterview(user);
    await db.pg.query("update sessions set job_description = 'Run our database' where id = $1", [id]);
    await db.addQuestion(id);
    embed.mockClear();
    expect((await (await ask(user, id)).json()).comesBackTo).toBeNull();
    expect(embed).not.toHaveBeenCalled();
  });

  it("forgets when the interview is deleted", async () => {
    const user = await db.addUser("pack");
    const { sessionId } = await answered(user, "Explain database locks.");
    await deleteInterview(post({ sessionId, accessToken: user }));
    expect(await remembered(user)).toBe(0);
  });

  it("never gets in the way when it breaks", async () => {
    const user = await db.addUser("pack");
    await answered(user, "Explain database locks.");
    embed.mockRejectedValue(new Error("down"));
    await answered(user, "Explain database indexes.");
    expect(await remembered(user)).toBe(1);
    expect((await secondQuestion(user, "You will run our database.")).comesBackTo).toBeNull();
  });
});
