# Hirehearsal

Practice job interviews with Ash, an AI interviewer, by voice or on a video call. Ash asks real questions, digs into weak answers, then scores each one and says what to fix.

**Live site: [hirehearsal.vercel.app](https://hirehearsal.vercel.app)**

[![Tests](https://github.com/janamrangani/hirehearsal/actions/workflows/tests.yml/badge.svg)](https://github.com/janamrangani/hirehearsal/actions/workflows/tests.yml)

![The Hirehearsal home page, with Ash on a video call](docs/home.jpg)

## What it does

- **Three kinds of question.** Behavioral (your past work), technical (the skills the job needs, explained out loud) and coding (solved in an editor).
- **Built for one job.** Questions follow the style of 19 companies, or one you type in. Interview Pack users can add a job description and a resume.
- **Voice or video call.** Ash speaks each question, and answers can be spoken or typed. The camera picture never leaves the visitor's screen.
- **Follow-ups.** Up to 2 per question when an answer is vague or wrong.
- **Feedback.** A score out of 10, what was strong and what to improve, with every question, follow-up and answer saved to review later.
- **Speaking feedback.** The length and pace of each spoken answer, with a short tip.
- **Weak-spot memory.** Ash remembers weak answers and comes back to the ones that matter for the next job.
- **Progress.** Scores over time and an average for each kind of question.
- **Countdown Kit.** Seven documents for the days before an interview, such as a LinkedIn rewrite and a thank-you email.

## Plans

| Plan | Price | Includes |
|---|---|---|
| Free | $0 | 2 interviews a month, with scores |
| Interview Pack | $17 once | 5 interviews in 30 days, job description and resume questions, follow-ups, full feedback, Countdown Kit |
| Unlimited | $25 a month | Coming soon |

Each interview has up to 10 questions.

## Built with

Next.js 16, React 19, TypeScript and Tailwind CSS. Supabase for accounts and data, OpenAI for questions, feedback and Ash's voice, Stripe for payments, and Vercel for hosting.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer, and accounts with Supabase, OpenAI and Stripe.

1. Install the packages:
   ```bash
   npm install
   ```
2. Create a Supabase project, then run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor.
3. Copy the settings file and fill in your own keys. Never upload `.env.local`.
   ```bash
   cp .env.example .env.local
   ```
4. Start the site, then open http://localhost:3000:
   ```bash
   npm run dev
   ```

To test payments, use Stripe's test mode and send the `checkout.session.completed` event to `/api/webhook`.

## Tests

```bash
npm test
```

The tests run the real server code against a real Postgres database, held in memory and built from `supabase/schema.sql`. Only the AI is pretend, so they need no keys and cost nothing. They cover:

- **Plan limits**, including many interviews started at the same moment and interviews that fail to start
- **Access**: nobody can read or change someone else's interviews, through the site or by going straight to the database
- **Payments**: Stripe signatures, unpaid orders and repeated notices
- **Interviews**: questions, follow-ups, scores, and what free users can see
- **Weak-spot memory**: what is remembered, matched, kept private and forgotten
- **Smaller rules**: speaking tips, progress charts, passwords

They also check the maths behind the scoring check below.

GitHub runs them and a full build (which checks the types) on every change.

## How good is the AI's scoring?

I scored 78 sample answers by hand, before seeing any AI score, and compared mine with the AI's. The last 30 are a fair test, because the prompt was finished before I scored them.

| On the 30 fresh answers | AI | Giving everyone the average score |
|---|---|---|
| Of two answers to one question, picks the one I preferred | **30 of 30** | none |
| Agreement beyond luck (weighted kappa) | **0.79** | 0 |
| Average gap, out of 10 | 1.7 points | 2.8 points |
| Within 1 point of me | 40% | 23% |

- **It's good at telling better answers from worse ones.** Over all 78 it put them in my order 70 times out of 74. I added this measure after seeing the results, and the answers were written to differ in quality, which makes it easier.
- **Its exact scores are too strict.** It averaged 1.4 points below me on the fresh answers, and almost never gives a 9 or 10.
- **Telling it what each score means helped.** Within 1 point went from 27% to 40% on the fresh answers.
- **It's steady.** Asked 3 times, its scores for the same answer never moved by more than 1 point.
- **It wasn't fooled** by a sample answer that told it to give a 10.

It's a small check. The answers were written by an AI, and only one person scored them. The [full results](evals/RESULTS.md) have the details and the biggest disagreements.

- `npm run eval:score` opens the page for scoring answers by hand.
- `npm run eval` has the AI score them and writes the results. It needs an OpenAI key. Replies are saved, so running it again costs nothing.

## How the weak-spot memory works

This is retrieval-augmented generation (RAG): find the useful past material first, then let the AI write with it.

1. When an answer scores 6 or less, the question and what was missing are turned into an embedding (a list of numbers that captures the meaning) and saved in Postgres with pgvector.
2. Every second question, the job is embedded too, and Postgres finds the closest weak spot of the same type.
3. If it's close enough, it goes into the prompt, and Ash tests the same skill in a new situation. If nothing fits, Ash asks a normal question.

On 18 jobs it hadn't seen, it picked a fitting weak spot for **11 of 13** (matching words managed 3), and stayed quiet for all 5 unrelated jobs. The samples were written by an AI. See the [full results](evals/MEMORY.md), or run `npm run eval:memory`.

A person has a few dozen weak spots at most, so Postgres compares them all and there's no vector index.

## Where things are

| Path | What's there |
|---|---|
| `app/page.tsx` | Home page |
| `app/start`, `app/session` | Starting and doing an interview |
| `app/review`, `app/history`, `app/dashboard` | Past interviews and scores |
| `app/kit`, `app/pricing`, `app/profile` | Countdown Kit, plans, account and resume |
| `app/api` | Server code: questions, follow-ups, feedback, voice, payments |
| `app/components` | Shared parts, including Ash and the call screen |
| `lib/prompts.ts` | The instructions behind the questions and feedback |
| `lib/memory.ts` | Remembering weak answers and finding them again |
| `lib/ai.ts` | Every call to OpenAI |
| `supabase/schema.sql` | The full database setup |
| `tests` | Automatic tests |
| `evals` | The scoring check: sample answers, scores and results |

The other files in `supabase/` are updates for databases made before those features existed. A new database only needs `schema.sql`.

## Publishing

Vercel publishes every change on the `main` branch. If a change needs a database update, run its SQL in Supabase first.
