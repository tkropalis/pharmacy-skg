/**
 * GET /api/indexnow/: tells Bing, and the engines that share IndexNow with it (Yandex, Seznam,
 * Naver), that each city's page for today has changed. ChatGPT search, Copilot and DuckDuckGo
 * answer from Bing's index, and Bing crawled the site about 5 times a day in December 2026
 * against Googlebot's 128. A Vercel Cron Job calls it every hour; it sends only at 00:45, after
 * the midnight rebuild moves the pages to the new day, and at 07:45 and 19:45, after the data
 * updates. The list of cities is read from the live site's /data/index.json, so a new area needs
 * no change here.
 *
 * The key is public by design: Bing checks it against /<key>.txt on the site.
 *
 * Environment:
 *   CRON_SECRET      as for /api/cron: without it every request is refused
 *   PUBLIC_SITE_URL  the public origin, default https://farmakeiotwra.gr
 *
 * Self-contained on purpose (no imports from src/): Vercel bundles api/ on its own.
 */

export const INDEXNOW_KEY = 'fdcd0aa122176f48c964d68634dd81fb';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const DEFAULT_ORIGIN = 'https://farmakeiotwra.gr';
/** The hours (0 to 23, Athens time) at which it sends. */
export const HOURS: readonly number[] = [0, 7, 19];
/** The Firewall lets this User-Agent read /data/ (apps/web/README.md, Firewall). */
const DATA_USER_AGENT = 'pharmacy-skg-freshness (+https://github.com/tkropalis/pharmacy-skg)';
const TIMEOUT_MS = 8000;

/** The part of /data/index.json read here (src/lib/national.ts). */
interface IndexCity {
  readonly id: string;
  readonly duties: unknown;
}

/** The hour of `now` in Athens, 0 to 23. */
export function athensHour(now: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Athens',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(hour);
}

/** Each city's page for today, Greek and English, for the cities that publish duty lists. */
export function todayUrls(origin: string, cities: readonly IndexCity[]): string[] {
  return cities
    .filter((city) => city.duties !== null && /^[a-z][a-z0-9-]*$/.test(city.id))
    .flatMap((city) => [`${origin}/efimeries/${city.id}/`, `${origin}/en/duty/${city.id}/`]);
}

function reply(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
  const hour = athensHour(now);
  if (!HOURS.includes(hour)) return reply(200, `Not its hour (${hour}:00 in Athens).`);

  const origin = (env['PUBLIC_SITE_URL'] || DEFAULT_ORIGIN).replace(/\/+$/, '');
  let urls: string[];
  try {
    const response = await doFetch(`${origin}/data/index.json`, {
      headers: { 'User-Agent': DATA_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`indexnow: /data/index.json answered ${response.status}`);
      return reply(502, `The site answered ${response.status}.`);
    }
    const index = (await response.json()) as { cities?: readonly IndexCity[] };
    urls = todayUrls(origin, index.cities ?? []);
  } catch (error) {
    console.error(`indexnow: /data/index.json: ${errorText(error)}`);
    return reply(502, 'The site did not answer.');
  }
  if (urls.length === 0) return reply(200, 'No pages to send.');

  try {
    const response = await doFetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(origin).host,
        key: INDEXNOW_KEY,
        keyLocation: `${origin}/${INDEXNOW_KEY}.txt`,
        urlList: urls,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 200 sent, 202 accepted while the key is checked; anything else is a refusal.
    if (response.status !== 200 && response.status !== 202) {
      console.error(`indexnow: IndexNow answered ${response.status}`);
      return reply(502, `IndexNow answered ${response.status}.`);
    }
  } catch (error) {
    console.error(`indexnow: ${errorText(error)}`);
    return reply(502, 'IndexNow did not answer.');
  }
  return reply(200, `Sent ${urls.length} pages.`);
}

export function GET(request: Request): Promise<Response> {
  return handle(request);
}
