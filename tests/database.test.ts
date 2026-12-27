// What a visitor could do by talking to the database directly, skipping our server.
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, readSql, type Database } from "./helpers/database";

let db: Database;
let me: string;
let other: string;
let otherInterview: string;

beforeAll(async () => {
  db = await createDatabase();
  me = await db.addUser();
  other = await db.addUser("pack");
  otherInterview = await db.addInterview(other);
  const question = await db.addQuestion(otherInterview);
  await db.pg.query("insert into feedback (session_id, question_id, score, gaps_text) values ($1, $2, 5, 'secret')", [otherInterview, question]);
});

describe("database rules", () => {
  it("gives every new user a free profile", async () => {
    expect(await db.asUser(me, "select plan from profiles")).toEqual([{ plan: "free" }]);
  });

  it("hides other people's data", async () => {
    for (const table of ["sessions", "questions", "answers", "user_resumes", "payment_history"]) {
      expect(await db.asUser(me, `select id from ${table}`)).toEqual([]);
    }
    expect(await db.asUser(me, "select id, score from feedback")).toEqual([]);
    expect(await db.asUser(other, "select id from sessions")).toHaveLength(1);
  });

  it("won't let users give themselves a paid plan", async () => {
    await db.asUser(me, "update profiles set plan = 'admin' where id = $1", [me]).catch(() => {});
    expect((await db.one<any>("select plan from profiles where id = $1", [me])).plan).toBe("free");
  });

  it("won't let users open interviews or touch the interview count", async () => {
    await expect(db.asUser(me, "insert into sessions (user_id, company_id, role) values ($1, $2, 'x')", [me, db.companyId])).rejects.toThrow(/permission denied/);
    await expect(db.asUser(other, "delete from interview_usage")).rejects.toThrow(/permission denied/);
    await expect(db.asUser(other, "delete from sessions")).rejects.toThrow(/permission denied/);
  });

  it("won't show paid feedback or the waitlist", async () => {
    await expect(db.asUser(other, "select gaps_text from feedback")).rejects.toThrow(/permission denied/);
    await expect(db.asUser(me, "select email from waitlist")).rejects.toThrow(/permission denied/);
  });

  it("won't let users read or search anyone's weak spots", async () => {
    await expect(db.asUser(other, "select gaps_text from weak_spots")).rejects.toThrow(/permission denied/);
    await expect(
      db.asUser(other, "select * from match_weak_spots($1, 'technical', $1, null, 0)", [other])
    ).rejects.toThrow(/permission denied/);
  });

  it("gets the same weak-spot setup from schema.sql and from the update", () => {
    expect(readSql("schema.sql")).toContain(readSql("weak-spots.sql").split("\n").slice(2).join("\n"));
  });

  it("only accepts scores from 1 to 10", async () => {
    await expect(db.pg.query("update feedback set score = 11")).rejects.toThrow(/check constraint/);
  });

  it("counts an interview once, at its first question", async () => {
    const used = () => db.count("interview_usage", "user_id = $1", [me]);
    const id = await db.addInterview(me);
    expect(await used()).toBe(0);
    await db.addQuestion(id, 1);
    await db.addQuestion(id, 2);
    expect(await used()).toBe(1);
  });

  it("can be set up again without losing or double counting anything", async () => {
    const before = [await db.count("interview_usage"), await db.count("companies"), await db.count("questions")];
    for (const file of ["schema.sql", "interview-usage.sql", "speaking-feedback.sql", "follow-up-questions.sql", "weak-spots.sql"]) {
      await db.pg.exec(readSql(file));
    }
    expect([await db.count("interview_usage"), await db.count("companies"), await db.count("questions")]).toEqual(before);
  });
});
