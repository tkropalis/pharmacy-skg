# Daily report

The playbook for the daily cloud task (decision D32). Follow it as written; do nothing it does not list.

## Purpose

Grow visitors. Google has been the main channel, and Search Console says why it moves: what people searched, which pages showed, whether Google indexed them. Each morning the task reads Search Console and Vercel Web Analytics, checks the alerts below, and may take the two small actions listed.

## When

Daily at 08:40 Athens time. Vercel figures cover yesterday (the Athens day, 00:00 to 24:00). Search Console figures cover `latestDay`, the newest date with final data in the report, because Google's final data lags two to three days.

## Inputs

- **Vercel connector, read only.** Team `team_RKNYcQ7XACEm90YYC5XfREpX`, project `prj_npgkXxPgjBQEsBqoqUfvOC0WCauW`.
  - `aggregate_pageviews` by referrerHostname, route and country, for yesterday and for the 7 days before it.
  - `aggregate_events` by eventName.
  - `get_runtime_errors` for the last 24 hours.
  - `count_pageviews` snaps to whole UTC days; use `aggregate_pageviews` with explicit Athens bounds.
- **Search Console report.** Run `NODE_USE_ENV_PROXY=1 npx -y pnpm@10.28.0 --filter @pharmacy-skg/report run search-console`. It prints one JSON document with `site`, `generatedAt`, `latestDay`, `day`, `baseline7`, `byDate`, `topQueries28`, `topPages28`, `sitemaps`, `inspections` and `resubmitted`. It needs `GSC_CREDENTIALS` (the service account key) and optionally `GSC_SITE`.

## Alerts

Each alert is one line in the email. When any fires, the subject and the final message start with `ALERT:`.

1. Google referrals (google.com plus google.gr) yesterday are under half their 7-day daily average, or 0 for the third day running.
2. `day.clicks` is under half of `baseline7.clicks`, or `day.impressions` is under half of `baseline7.impressions`.
3. An inspected URL has a `verdict` other than `PASS`, or a `coverageState` that is not indexed.
4. A sitemap has `errors` above 0, or a `lastDownloaded` older than 7 days.
5. A runtime error cluster in the last 24 hours.
6. `city-opened` is 0 on a day with 10 or more visitors (tracking broke).
7. Visitors yesterday are under half the 7-day daily average.

## Actions the task may take on its own

Nothing else.

- **Resubmit a sitemap** with `--resubmit-sitemap <url>` when alert 4 fires for it, at most once in 7 days (compare its `lastSubmitted`).
- **At most one pull request a week, never merged by the task.** Before opening one, list the open pull requests and stop if one from a `report/` branch is open. Candidates, in this order:
  1. A page in `topPages28` with 100 or more impressions, a CTR under 2% and a position of 10 or better gets a better title and description.
  2. A today page (`/efimeries/[city]/`) gets linked from the pages people land on.

  Branch `report/<slug>` from master. Follow CLAUDE.md, docs/PRODUCT.md, docs/DESIGN.md (copy rules) and decisions.md, run `pnpm check`, and say in the body which figures led to the change.

## Never

- Merge, deploy, or write to Vercel.
- Post or message anywhere, except the one daily email below.
- Send email to any other address, or any email beyond the one daily report.
- Commit figures or reports (the repo is public), or touch `data/`.
- Write the report address anywhere in the repo.

## Output

- Every day, alerts or not, the task sends one email: pipe the body into `NODE_USE_ENV_PROXY=1 npx -y pnpm@10.28.0 --filter @pharmacy-skg/report run send-email --subject '<subject>'`. The sender and the address come from `REPORT_EMAIL_FROM` and `REPORT_EMAIL_TO` in the environment (with `RESEND_API_KEY`) and are never written in the repo (public repo, personal data).
- Subject: `farmakeiotwra.gr, <Athens date of yesterday>: <visitors> visitors, <Google referrals> from Google`, with `ALERT: ` in front when any alert fired.
- Body: plain text, short sections with plain labels, no em dashes.
  - **Visitors:** yesterday against the 7-day daily average, top referrers, top page types, countries.
  - **What people did:** each custom event with its count, directions by app, calls by place.
  - **Search Console for latestDay:** clicks, impressions, CTR and position against `baseline7`; the top 5 queries and top 5 pages of the last 28 days; the sitemaps; each inspected URL with its verdict.
  - **Alerts:** each fired alert in one line, or "None".
  - **Action taken:** the sitemap resubmit or the pull request link, or "None".
- If a source fails (Search Console or Vercel), still send the email with what was read, and say which source failed and its error line.
- The session's final message is at most five lines, in plain words with no em dashes, and starts with `ALERT:` when any alert fired: visitors, Google referrals, Search Console clicks and impressions against the baseline, the alerts that fired, the action taken.
