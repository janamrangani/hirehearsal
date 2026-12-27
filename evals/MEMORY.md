# Does Ash come back to the right weak spot?

A made-up user has 24 weak spots, from databases to finance. For each job, the memory should pick one the job really needs, or stay quiet when none fits. The cutoff (0.28) was chosen on 8 other jobs before these 18 were run.

| | Memory (embeddings) | Matching words | Picking at random |
|---|---|---|---|
| Picks a weak spot that fits the job | **11 of 13** | 3 of 13 | about 1.3 of 13 |
| Stays quiet for an unrelated job | **5 of 5** | not tested | never |

## Every job

| Job | Closest weak spots | Should be one of | Right? |
|---|---|---|---|
| Database Administrator | access (0.34), cache (0.28), index (0.25) | index, locks | **no** |
| Site Reliability Engineer | alerts (0.31), deploy (0.30), access (0.29) | deploy, alerts | yes |
| Mobile Web Engineer | css (0.42), a11y (0.39), cache (0.31) | react, a11y, css, cache | yes |
| Machine Learning Engineer | features (0.43), overfit (0.41), sql_report (0.24) | overfit, features | yes |
| Business Intelligence Analyst | dashboard (0.41), access (0.36), sql_report (0.34) | sql_report, dashboard | yes |
| Security Analyst | access (0.41), threat (0.41), alerts (0.30) | threat, access | yes |
| Investment Banking Associate | dcf (0.36), working_cap (0.28), budget (0.28) | dcf, working_cap | yes |
| Finance Business Partner | budget (0.43), working_cap (0.35), dashboard (0.33) | budget, working_cap | yes |
| Content and Search Manager | seo (0.45), funnel (0.34), cache (0.31) | seo, funnel | yes |
| Product Manager | priorities (0.32), budget (0.28), access (0.26) | priorities, abtest, funnel | yes |
| Construction Project Manager | schedule (0.27), budget (0.26), css (0.24) | schedule, budget | **no**, stayed quiet |
| Platform Engineer | queue (0.39), access (0.31), api (0.30) | queue, api, deploy | yes |
| Conversion Specialist | abtest (0.44), funnel (0.39), seo (0.33) | abtest, funnel | yes |
| Veterinary Assistant | features (0.22), alerts (0.21), access (0.18) | none | yes |
| Electrician | alerts (0.20), working_cap (0.19), css (0.18) | none | yes |
| Yoga Instructor | css (0.11), features (0.11), queue (0.11) | none | yes |
| Long-Haul Truck Driver | sql_report (0.16), deploy (0.16), working_cap (0.16) | none | yes |
| Wedding Florist | css (0.20), sql_report (0.19), funnel (0.16) | none | yes |

## What this doesn't show

- The weak spots, the jobs and the right picks were all written by an AI. Real ones will be messier.
- 18 jobs is a small set.
- It checks which weak spot is found, not how good the new question is.
- Most people have only a few weak spots, where a simpler search would do nearly as well.
