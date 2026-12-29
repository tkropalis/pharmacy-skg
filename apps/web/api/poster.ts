/**
 * GET /api/poster: where a poster's QR code leads (decision D34). The code holds
 * "HTTPS://FRMK.APP/K7M"; vercel.json rewrites such an address here, and this opens the home
 * screen starting from the place where that poster hangs. The id and the position go in the hash,
 * which browsers never send to a server (public/poster.js reads it). The redirect is temporary,
 * so a poster that moves only needs a new position. An unknown id still opens the home screen: a
 * printed poster must never lead to an error.
 *
 * Environment:
 *   POSTERS  where each poster hangs, as JSON: {"K7M":[40.6326,22.9409]}. It is written by
 *            scripts/poster-link.ts and kept out of the repository, which is public.
 *
 * Self-contained on purpose (no imports from src/): Vercel bundles api/ on its own.
 */

const HOME = 'https://farmakeiotwra.gr/';
/** Three capitals or digits, without 0, O, 1 and I, as in src/lib/poster.ts. */
const POSTER_ID = /^[2-9A-HJ-NP-Z]{3}$/;

/** The poster's position, or null when it is unknown or the table cannot be read. */
function placeOf(id: string, table: string | undefined): readonly [number, number] | null {
  if (!table) return null;
  try {
    const places = JSON.parse(table) as Record<string, unknown>;
    const place = Object.hasOwn(places, id) ? places[id] : null;
    if (!Array.isArray(place)) return null;
    const [lat, lon] = place as unknown[];
    return typeof lat === 'number' && typeof lon === 'number' ? [lat, lon] : null;
  } catch {
    console.error('poster: POSTERS is not valid JSON');
    return null;
  }
}

/** Handles one request. `env` is for tests. */
export function handle(
  request: Request,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Response {
  const id = (new URL(request.url).searchParams.get('id') ?? '').toUpperCase();
  let location = HOME;
  if (POSTER_ID.test(id)) {
    const place = placeOf(id, env['POSTERS']);
    location += `#poster=${id}`;
    if (place !== null) location += `&lat=${place[0]}&lon=${place[1]}`;
  }
  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

export function GET(request: Request): Response {
  return handle(request);
}
