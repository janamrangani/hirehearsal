# How well the AI scores answers

One person scored 30 sample answers from 1 to 10 before seeing any AI score. Then `gpt-6-luna` scored the same answers with the exact prompt the site uses.

| | AI | Giving everyone the average |
|---|---|---|
| Within 1 point of the person | **40%** (likely 23% to 60%) | 23% |
| Average gap | **1.7 points** (likely 1.4 to 2.0) | 2.8 points |
| Exactly the same | 7% | 3% |
| Agreement beyond luck (weighted kappa) | 0.79 (likely 0.72 to 0.84) | 0.00 |
| Of two answers to one question, picks the one the person preferred | **30 of 30** | none |
| AI kinder (+) or stricter (-) | -1.4 points | |

Asked 3 times, the AI's scores for an answer stayed within 1 point of each other 100% of the time. The table uses the first score, as the site does.

## What this says

- **It ranks answers well.** Over all 78 answers it put two answers to the same question in the person's order 70 times out of 74. This measure was added after seeing the results, and the answers were written to differ in quality, which makes it easier.
- **Its exact number is less reliable,** and it rarely gives top marks. The person gave 19 answers a 9 or 10. The AI gave 1 of them a 9 or 10.

## Before and after adding a scoring scale

The first prompt never said what each score means, so a scale was added, using the 48 earlier answers to try it out. The 30 fresh answers were written before that change and scored after it, so they are the fair test.

| Within 1 point, and average gap | First prompt | With the scale |
|---|---|---|
| 30 fresh answers | 27%, gap 2.0 | 40%, gap 1.7 |
| 48 earlier answers | 71%, gap 1.3 | 69%, gap 1.2 |
| All 78 | 54%, gap 1.6 | 58%, gap 1.4 |

The person also scored higher in the second round, so the two rounds can't be compared directly.

## By kind of question

| | Answers | Average gap | Within 1 point | Kinder or stricter |
|---|---|---|---|---|
| Behavioral | 12 | 1.6 | 50% | -1.6 |
| Technical | 9 | 1.9 | 33% | -1.7 |
| Coding | 9 | 1.7 | 33% | -0.8 |

## Biggest disagreements

**r03b: person 10, AI 7**

~~~text
Interviewer: Tell me about a time you had to hit a deadline that seemed impossible.
Candidate: The demo was moved up from six weeks to three. I listed all 14 features and asked the sales lead which ones the customer would actually click on. It was five. We built those properly, used fixed sample data for two more, and told the customer which ones those were. We made the date and won the deal. The cost was that two people worked one weekend, and I gave them the following Friday off.
~~~

**r06b: person 10, AI 7**

~~~text
Interviewer: A website is down. Walk me through your first ten minutes.
Candidate: First, is it down for everyone or only some? I check that from outside, not only our own dashboards. Then I say in the incident channel that I'm on it, so two people don't both start changing things. Next I ask what changed: a release, a setting, a certificate, a traffic jump. If we released 20 minutes ago I roll it back before I understand why, because getting users back comes first. If nothing changed, I follow the request path from the front: DNS, load balancer, app, database. At ten minutes I post an update even if I have nothing, and pull in someone else if I'm stuck.
~~~

**r06c: person 7, AI 4**

~~~text
Interviewer: A website is down. Walk me through your first ten minutes.
Candidate: I'd look at the monitoring to see what is failing, and check the logs. Then I'd check if there was a new deployment, and if there was I'd roll it back. I'd also let my team know that the site is down.
~~~

**r07c: person 6, AI 3**

~~~text
Interviewer: An ad campaign is getting lots of clicks but almost no sales. How would you find out why?
Candidate: Maybe the landing page isn't good. I'd check it and see if it matches the ad, and if it's easy to buy. I'd also check if we target the right people.
~~~

**r10c: person 10, AI 7**

~~~text
Interviewer: You have a list of plays, each with a user and a song. Return each user's most played song.
Candidate: from collections import Counter, defaultdict

def solution(plays):
    # One counter per user, filled in a single pass
    counts = defaultdict(Counter)
    for user, song in plays:
        counts[user][song] += 1
    # most_common keeps the first one it met on a tie, so the earliest played song wins
    return {user: c.most_common(1)[0][0] for user, c in counts.items()}
# If the plays didn't fit in memory, I'd do this as a grouped query in the database.
~~~

## What this doesn't show

- The answers were written by an AI for this check. Real answers will be messier.
- One person's scores are an opinion, not the truth. They also saw short notes on what a good answer covers, which the AI didn't.
- A disagreement isn't always the AI's mistake. Some of the answers contain errors that are easy to miss.
- 10 questions is a small set, so the likely ranges matter more than the exact numbers.
- If the prompt is changed to do better here, it needs new answers for a fair result.
