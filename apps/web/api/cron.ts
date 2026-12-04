/**
 * GET /api/cron/: starts a GitHub Actions workflow from a Vercel Cron Job (decision D31).
 * GitHub starts its own scheduled runs hours late and drops some (2.5 to 9.5 hours late in
 * November 2026); a workflow_dispatch starts at once. vercel.json runs this every hour on two
 * schedules; the schedule names the job, and the hour in Athens decides whether it is the job's
 * hour, so summer time needs no change.
 *
 * Environment:
 *   CRON_SECRET           Vercel sends it as a bearer token with every cron request; without
 *                         it every request is refused
 *   GITHUB_ACTIONS_TOKEN  fine-grained token with Actions read/write on the one repository;
 *                         without it nothing starts here and GitHub's own schedule runs
 *   GITHUB_REPO           "owner/name", default tkropalis/pharmacy-skg
 *
 * Self-contained on purpose (no imports from src/): Vercel bundles api/ on its own.
 */

const DEFAULT_REPO = 'tkropalis/pharmacy-skg';
const BRANCH = 'master';
const GITHUB_TIMEOUT_MS = 8000;

export interface Job {
  /** The workflow file under .github/workflows/. */
  readonly workflow: string;
  /** The hours (0 to 23, Athens time) at which it starts. */
  readonly hours: readonly number[];
}

/** The cron schedules in vercel.json, each with its job. */
export const JOBS: Readonly<Record<string, Job>> = {
  // Update data at 06:20 and 18:20.
  '20 * * * *': { workflow: 'update-data.yml', hours: [6, 18] },
  // The rebuild that moves the search-engine pages to the new day, at 00:05.
  '5 * * * *': { workflow: 'rebuild.yml', hours: [0] },
};

/** The hour of `now` in Athens, 0 to 23. */
export function athensHour(now: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Athens',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(hour);
}

function reply(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** Handles one cron request. `env`, `now` and `doFetch` are for tests. */
export async function handle(
  request: Request,
  env: Readonly<Record<string, string | undefined>> = process.env,
  now: Date = new Date(),
  doFetch: typeof fetch = fetch,
): Promise<Response> {
  const secret = env['CRON_SECRET'];
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return reply(401, 'Not a cron request.');
  }
  const job = JOBS[request.headers.get('x-vercel-cron-schedule') ?? ''];
  if (!job) return reply(400, 'Unknown schedule.');
  const hour = athensHour(now);
  if (!job.hours.includes(hour)) {
    return reply(200, `${job.workflow}: not its hour (${hour}:00 in Athens).`);
  }
  const token = env['GITHUB_ACTIONS_TOKEN'];
  if (!token) return reply(503, 'GITHUB_ACTIONS_TOKEN is not set: GitHub’s own schedule runs.');

  const repo = env['GITHUB_REPO'] || DEFAULT_REPO;
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${job.workflow}/dispatches`;
  try {
    const response = await doFetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'pharmacy-skg-cron',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: BRANCH }),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (response.status !== 204) {
      console.error(`${job.workflow}: GitHub answered ${response.status}`);
      return reply(502, `GitHub answered ${response.status}.`);
    }
  } catch (error) {
    console.error(`${job.workflow}: ${error instanceof Error ? error.message : String(error)}`);
    return reply(502, 'GitHub did not answer.');
  }
  return reply(200, `${job.workflow}: started.`);
}

export function GET(request: Request): Promise<Response> {
  return handle(request);
}
