# Daily report

The playbook for the daily cloud task (decision D32). Follow it as written; do nothing it does not list.

## Purpose

Grow visitors. Google has been the main channel, and Search Console says why it moves: what people searched, which pages showed, whether Google indexed them. Each morning the task reads Search Console and Vercel Web Analytics, checks the alerts below, and may take the two small actions listed.

## When

Daily at 08:40 Athens time. Vercel figures cover yesterday (the Athens day, 00:00 to 24:00). Search Console figures cover `latestDay`, the newest date with final data in the report, because Google's final data lags two to three days.

## Inputs

- **Vercel connector, read only.** Team `team_RKNYcQ7XACEm90YYC5XfREpX`, project `prj_npgkXxPgjBQEsBqoqUfvOC0WCauW`.
  - `aggregate_pageviews` for yesterday's totals (no `by`), by route, and by referrerHostname and country for the alerts, plus the 7 days before yesterday for the averages.
  - `aggregate_events` by eventName (the names in `apps/web/src/lib/analytics.ts`).
  - `get_runtime_errors` for the last 24 hours.
  - `count_pageviews` snaps to whole UTC days; use `aggregate_pageviews` with explicit Athens bounds.
- **Search Console report.** Run `NODE_USE_ENV_PROXY=1 npx -y pnpm@10.28.0 --silent --filter @pharmacy-skg/report run search-console > gsc.json`. Keep `--silent` in every pnpm command here: without it pnpm prints its `> @pharmacy-skg/report ...` banner on stdout and the JSON no longer parses. It prints one JSON document with `site`, `generatedAt`, `latestDay`, `day`, `baseline7`, `byDate`, `topQueries28`, `topPages28`, `sitemaps`, `inspections` and `resubmitted`. It needs `GSC_CREDENTIALS` (the service account key) and optionally `GSC_SITE`.

## Alerts

Each alert that fires becomes one entry in the report's `todo`, written as the thing to do. The email shows them in a box under the figures; the subject stays the same whether or not any fired.

1. Google referrals (google.com plus google.gr) yesterday are under half their 7-day daily average, or 0 for the third day running.
2. `day.clicks` is under half of `baseline7.clicks`, or `day.impressions` is under half of `baseline7.impressions`.
3. An inspected URL has a `verdict` other than `PASS` (its `coverageState` comes in Greek, so the verdict is the test).
4. A sitemap has `errors` above 0, or a `lastDownloaded` older than 7 days.
5. A runtime error cluster in the last 24 hours.
6. `city-opened` is 0 on a day with 10 or more visitors (tracking broke).
7. Visitors yesterday are under half the 7-day daily average.

## Actions the task may take on its own

Nothing else.

- **Resubmit a sitemap** by adding `--resubmit-sitemap <url>` to the search-console command when alert 4 fires for it, at most once in 7 days (compare its `lastSubmitted`).
- **At most one pull request a week, never merged by the task.** Before opening one, list the open pull requests and stop if one from a `report/` branch is open. Candidates, in this order:
  1. A page in `topPages28` with 100 or more impressions, a CTR under 2% and a position of 10 or better gets a better title and description.
  2. A today page (`/efimeries/[city]/`) gets linked from the pages people land on.

  Branch `report/<slug>` from master. Follow CLAUDE.md, docs/PRODUCT.md, docs/DESIGN.md (copy rules) and decisions.md, run `pnpm check`, and say in the body which figures led to the change.

## Never

- Merge, deploy, or write to Vercel.
- Post or message anywhere, except the one daily email below.
- Use PushNotification or any notification other than the daily email.
- Send email to any other address, or any email beyond the one daily report.
- Commit figures or reports (the repo is public), or touch `data/`.
- Write the report address anywhere in the repo.

## Output

Every day, alerts or not, the task sends one email. It writes the report as one JSON document and pipes it into `NODE_USE_ENV_PROXY=1 npx -y pnpm@10.28.0 --silent --filter @pharmacy-skg/report run send-email`. The package checks it, builds the subject and renders the fixed layout as HTML with a plain-text fallback (`packages/report/src/render.ts`); an invalid report exits non-zero with the first bad field named. The task never writes the subject, the HTML or any layout itself. The sender and the address come from `REPORT_EMAIL_FROM` and `REPORT_EMAIL_TO` in the environment (with `RESEND_API_KEY`) and are never written in the repo (public repo, personal data).

The subject is always `Farmakeiotwra - Daily Usage Report (DD/MM/YY)`, the reported day, for example `Farmakeiotwra - Daily Usage Report (06/12/26)`.

### The report

```
{
  "date": "YYYY-MM-DD",
  "visitors": 35, "visitorsAvg7": 26.4,
  "pageviews": 61,
  "directions": 6, "calls": 4, "openApp": 2,
  "googleReferrals": 1, "googleReferralsAvg7": 4.3,
  "inspections": [{ "path": "/efimeries/attiki/", "indexed": false }],
  "todo": ["Request indexing in Search Console: /efimeries/attiki/"],
  "topPages": [{ "label": "Dated duty pages", "visitors": 14 }],
  "topQueries": [{ "query": "φαρμακεια ανοιχτα τωρα", "impressions": 388 }],
  "feedbackShown": 12, "feedbackUp": 3, "feedbackDown": 1, "feedbackClosed": 5,
  "actions": ["Resubmitted /sitemap-index.xml"],
  "failed": []
}
```

How to fill each field:

- **`date`**: yesterday, the Athens day.
- **`visitors`, `pageviews`**: one `aggregate_pageviews` call with no `by` grouping and yesterday's Athens bounds. Never sum grouped rows: visitors overlap, and the test run got 97 and then 92 for the same day that way.
- **`visitorsAvg7`**: the mean of the 7 days before yesterday, each an ungrouped daily total as above (or one call with `by: ["day"]`). `null` while fewer than 7 days of data exist since the site came back on 4 Dec 2026.
- **`googleReferrals`, `googleReferralsAvg7`**: the same two figures filtered to the Google referrers (google.com plus google.gr); the average is `null` under the same rule.
- **`directions`, `calls`, `openApp`**: the counts of `directions`, `call` and `open-app` from `aggregate_events` by eventName.
- **`inspections`**: the 5 inspected URLs from the Search Console report, path only. `indexed` is `verdict === 'PASS'`: Google returns `coverageState` in Greek for this property ("Υποβλήθηκε και ευρετηριάστηκε" means indexed), so never test the coverage text.
- **`topPages`**: at most 3, by visitors, with routes mapped to plain names: `/` is "Home", `/efimeries/[city]/[date]` "Dated duty pages", `/efimeries/[city]` and `/perioxi/*` "City pages", `/farmakeio/[id]` "Pharmacy pages", anything under `/en/` "English pages". Add up the routes that share a name.
- **`topQueries`**: at most 3 from `topQueries28`, with their impressions.
- **`todo`**: one entry per fired alert, written as the thing to do, at most about 90 characters (120 is refused). For example "Request indexing in Search Console: /efimeries/thessaloniki/, /efimeries/attiki/" or "Google clicks 0 on 5 Dec (avg 0.3)". Countries, sitemaps, runtime errors and the Search Console clicks and impressions have no block of their own; when their alert fires, it goes here.
- **`feedbackUp`, `feedbackDown`**: the thumbs on the "Did this help?" bar (decision D33): one `aggregate_events` call with `by: ["eventData/answer"]`, filtered to `eventName eq 'feedback'`, for yesterday's Athens bounds. `feedbackUp` is the `up` row, `feedbackDown` the `down` row; 0 when a row is missing. Comments never reach analytics; they go to the owner by email.
- **`feedbackShown`, `feedbackClosed`**: `feedbackShown` is the count of `feedback-shown` events for yesterday; `feedbackClosed` is the `ask` row of `aggregate_events` with `by: ["eventData/stage"]` filtered to `eventName eq 'feedback-closed'` (a close before any thumb; closing the comment after a thumb is not counted here). 0 when missing. The email works out Ignored itself (shown minus thumbs minus closed).
- **`actions`**: the sitemap resubmit or the pull request link; `[]` when none.
- **`failed`**: one line per source that failed, as `Search Console: <error line>` or `Vercel: <error line>`; `[]` when none. Still send the email with what was read.

Lists longer than the limits above are refused. Use plain words, no explanations and no em dashes. `packages/report/src/fixtures/daily-report.json` is a full example; `npx -y pnpm@10.28.0 --silent --filter @pharmacy-skg/report run preview <absolute path>.html` renders it to open in a browser.

### What the email shows

The name and the date; four tiles (Visitors with its average, Reached a pharmacy as directions plus calls, From Google with its average, Google indexed as indexed out of 5); the to-do box and the failed box when they have lines; Top pages; Google search, 28 days; Feedback (Helpful and Not helpful, yesterday's thumbs); and one footer line with the actions or "No action taken".

The session's final message is at most five lines, in plain words with no em dashes: visitors, Google referrals, Search Console clicks and impressions against the baseline, the alerts that fired, the action taken.
