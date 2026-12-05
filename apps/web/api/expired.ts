/**
 * GET /api/expired: where a dated duty page that no longer exists goes. A dated page
 * ('/efimeries/attiki/2026-11-08/') is built until a week after its date, then answers 404
 * (about 70 a day), losing whatever links and search results it had. vercel.json rewrites such
 * an address here only when no page matches, and this answers with a redirect to the city's page
 * for today: permanent for a day that has passed, temporary for one whose list is not out yet.
 *
 * Self-contained on purpose (no imports from src/): Vercel bundles api/ on its own.
 */

const CITY = /^[a-z][a-z0-9-]{0,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The city's page for today in each locale, as `dutyCityPath` in src/i18n/routes.ts. */
const TODAY_PATH: Readonly<Record<string, (city: string) => string>> = {
  el: (city) => `/efimeries/${city}/`,
  en: (city) => `/en/duty/${city}/`,
};

/** Today's date in Athens, 'YYYY-MM-DD'. */
export function athensDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Athens',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function notFound(): Response {
  return new Response('Not found.', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Handles one request. `now` is for tests. */
export function handle(request: Request, now: Date = new Date()): Response {
  const query = new URL(request.url).searchParams;
  const city = query.get('city') ?? '';
  const date = query.get('date') ?? '';
  const todayPath = TODAY_PATH[query.get('lang') ?? ''];
  if (!todayPath || !CITY.test(city) || !DATE.test(date)) return notFound();

  // A day before yesterday will not get a list any more. Yesterday's may still be added (its
  // night duties run into today), and a later date's surely: that redirect must not be kept.
  const past = date < athensDate(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  return new Response(null, {
    status: past ? 301 : 302,
    headers: {
      Location: todayPath(city),
      'Cache-Control': past ? 'public, max-age=86400' : 'no-store',
    },
  });
}

export function GET(request: Request): Response {
  return handle(request);
}
