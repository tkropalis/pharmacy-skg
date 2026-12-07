# Daily report

The playbook for the daily cloud task (decision D32). Follow it as written; do nothing it does not list.

## Purpose

Grow visitors. Google has been the main channel, and Search Console says why it moves: what people searched, which pages showed, whether Google indexed them. Each morning the task reads Search Console and Vercel Web Analytics, checks the alerts below, and may take the two small actions listed.

## When

Daily at 08:40 Athens time. Vercel figures cover yesterday (the Athens day, 00:00 to 24:00). Search Console figures cover `latestDay`, the newest date with final data in the report, because Google's final data lags two to three days.

## Inputs

- **Vercel connector, read only.** Team `team_RKNYcQ7XACEm90YYC5XfREpX`, project `prj_npgkXxPgjBQEsBqoqUfvOC0WCauW`.
  - `aggregate_pageviews` by referrerHostname, route and country, for yesterday and for the 7 days before it.
  - `aggregate_events` by eventName, with visitors; `directions` grouped by `eventData/app`; `call` grouped by `eventData/from` (the property names in `apps/web/src/lib/analytics.ts`).
  - `get_runtime_errors` for the last 24 hours.
  - `count_pageviews` snaps to whole UTC days; use `aggregate_pageviews` with explicit Athens bounds.
- **Search Console report.** Run `NODE_USE_ENV_PROXY=1 npx -y pnpm@10.28.0 --silent --filter @pharmacy-skg/report run search-console > gsc.json`. Keep `--silent` in every pnpm command here: without it pnpm prints its `> @pharmacy-skg/report ...` banner on stdout and the JSON no longer parses. It prints one JSON document with `site`, `generatedAt`, `latestDay`, `day`, `baseline7`, `byDate`, `topQueries28`, `topPages28`, `sitemaps`, `inspections` and `resubmitted`. It needs `GSC_CREDENTIALS` (the service account key) and optionally `GSC_SITE`.

## Alerts

Each alert that fires is one plain sentence in the report's `alerts`. The email shows them at the top of the body under "Worth a look"; the subject stays the same whether or not any fired.

1. Google referrals (google.com plus google.gr) yesterday are under half their 7-day daily average, or 0 for the third day running.
2. `day.clicks` is under half of `baseline7.clicks`, or `day.impressions` is under half of `baseline7.impressions`.
3. An inspected URL has a `verdict` other than `PASS`, or a `coverageState` that is not indexed.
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

Every day, alerts or not, the task sends one email. It writes the report as one JSON document and pipes it into `NODE_USE_ENV_PROXY=1 npx -y pnpm@10.28.0 --silent --filter @pharmacy-skg/report run send-email`. The package checks it, builds the subject and renders a fixed HTML layout with a plain-text fallback (`packages/report/src/render.ts`); an invalid report exits non-zero with the first bad field named. The task never writes the subject, HTML or layout itself. The sender and the address come from `REPORT_EMAIL_FROM` and `REPORT_EMAIL_TO` in the environment (with `RESEND_API_KEY`) and are never written in the repo (public repo, personal data).

The subject is always `farmakeiotwra.gr, <day> <short month>: <visitors> visitors, <Google referrals> from Google`, for example `farmakeiotwra.gr, 6 Dec: 35 visitors, 1 from Google`, with no prefix or marker.

### The report

```
{
  "date": "YYYY-MM-DD",          // yesterday, the Athens day reported
  "visitors": 35,
  "pageviews": 61,
  "googleReferrals": 1,          // google.com plus google.gr
  "alerts": ["..."],             // one plain sentence per fired alert; [] when none
  "actions": ["..."],            // the sitemap resubmit or the pull request link; [] when none
  "sections": [
    {
      "title": "...",
      "note": "...",                                         // optional, one line
      "rows": [{ "label": "...", "value": "...", "compare": "..." }],   // compare optional
      "table": { "columns": ["..."], "rows": [["..."]], "align": ["left", "right"] },   // align optional
      "failed": "..."                                        // the source's error line, instead of rows and table
    }
  ]
}
```

Every value in rows and tables is a string, already formatted ("1.4%", "9.8"). Each table row has one cell per column. Without `align`, columns whose cells are all numbers are right-aligned. Plain words, no em dashes. `packages/report/src/fixtures/daily-report.json` is a full example; `npx -y pnpm@10.28.0 --silent --filter @pharmacy-skg/report run preview <absolute path>.html` renders it to open in a browser.

### Sections, always in this order

1. **Visitors** (note: the day): rows Visitors, Pageviews and From Google, each with `compare` "7-day avg N"; a table of referrers (Referrer, Visitors).
2. **Page types**: a table (Page, Visitors) by route.
3. **Countries**: a table (Country, Visitors).
4. **What people did**: a table (Event, Count, Visitors), one row per custom event.
5. **Directions by app**: a table (App, Count) from `directions` grouped by `eventData/app`.
6. **Calls by place**: a table (Place, Count) from `call` grouped by `eventData/from`.
7. **Search Console** (note: "Search Console data for <latestDay>, Google's newest final day"): rows Clicks, Impressions, CTR and Position, each with `compare` "7-day avg N" from `baseline7`.
8. **Top queries, 28 days**: a table (Query, Clicks, Impressions, Position) of the top 5.
9. **Top pages, 28 days**: a table (Page, Clicks, Impressions, Position) of the top 5, paths without the origin.
10. **Sitemaps**: a table (Sitemap, Downloaded, Errors).
11. **Inspections**: a table (URL, Verdict, Coverage), one row per inspected URL.

The email adds "Worth a look" above the sections when `alerts` is not empty, and "Action taken" at the end ("None" when `actions` is empty).

If a source fails (Search Console or Vercel), still send the email: keep its sections, each with `failed` set to the source's error line, and fill the others with what was read.

The session's final message is at most five lines, in plain words with no em dashes: visitors, Google referrals, Search Console clicks and impressions against the baseline, the alerts that fired, the action taken.
