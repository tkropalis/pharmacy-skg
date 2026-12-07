/**
 * POST /api/feedback: a visitor's optional comment after a thumbs up or down, emailed privately
 * to the owner through Resend (decision D33). Never published, never sent to GitHub. A Vercel
 * serverless function (Node runtime, Web-standard handler).
 *
 * Environment (the same as the daily report, decision D32; never in the repo):
 *   RESEND_API_KEY     Resend API key
 *   REPORT_EMAIL_TO    the owner's address
 *   REPORT_EMAIL_FROM  the sender Resend accepts
 * Without any of them the function answers 503 and the bar says it was not sent.
 *
 * Self-contained on purpose (no imports from src/): Vercel bundles api/ on its own.
 * The comment is never logged here.
 */
import { z } from 'zod';

const RESEND_URL = 'https://api.resend.com/emails';
const MAX_BODY_BYTES = 8 * 1024;
const COMMENT_MAX = 1000;
const PAGE_MAX = 200;
const RESEND_TIMEOUT_MS = 8000;
/** Only `application/json`, optionally with a charset: nothing else is a JSON request. */
const JSON_CONTENT_TYPE = /^application\/json\s*(;\s*charset=["']?[\w-]+["']?\s*)?$/i;

// Best-effort limit per client: a Map in this function instance's memory. Instances come and go
// and do not share it, so it only slows down a careless loop. The real limit is a Vercel
// Firewall rate-limit rule for /api/feedback (apps/web/README.md).
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX_CLIENTS = 2000;
const recent = new Map<string, number[]>();

/** Forgets everything the limiter knows (tests). */
export function resetRateLimit(): void {
  recent.clear();
}

/** The first address of X-Forwarded-For (Vercel sets it), or 'unknown'. */
function clientOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  return forwarded.split(',')[0]?.trim().slice(0, 64) || 'unknown';
}

/** Counts a request; false when the client is over the limit. */
function allowed(client: string, now: number): boolean {
  const times = (recent.get(client) ?? []).filter((time) => now - time < RATE_WINDOW_MS);
  if (times.length >= RATE_LIMIT) {
    recent.set(client, times);
    return false;
  }
  times.push(now);
  recent.delete(client);
  recent.set(client, times);
  // Bounded memory: drop the oldest clients first.
  while (recent.size > RATE_MAX_CLIENTS) {
    const oldest = recent.keys().next();
    if (oldest.done) break;
    recent.delete(oldest.value);
  }
  return true;
}

// Control characters other than newline and tab, plus the Unicode line and paragraph separators.
// eslint-disable-next-line no-control-regex
const CONTROL_EXCEPT_NEWLINE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g;
// Zero-width characters, bidirectional marks, embeddings, overrides and isolates, the BOM.
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** The comment as plain multi-line text: no invisible or control characters, no long gaps. */
function cleanComment(value: string): string {
  return value
    .replace(INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_EXCEPT_NEWLINE, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const feedbackSchema = z.object({
  answer: z.enum(['up', 'down']),
  comment: z.string().trim().min(1).max(COMMENT_MAX),
  // The pathname only: a path, never a query or a fragment.
  page: z
    .string()
    .max(PAGE_MAX)
    .regex(/^\/[^\s?#]*$/),
});

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

const athensTime = new Intl.DateTimeFormat('el', {
  timeZone: 'Europe/Athens',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const ANSWER_LABELS = { up: 'Thumbs up', down: 'Thumbs down' } as const;

/** The email's subject and plain-text body. */
export function feedbackEmail(
  answer: 'up' | 'down',
  page: string,
  comment: string,
  at: Date,
): { subject: string; text: string } {
  const label = ANSWER_LABELS[answer];
  return {
    subject: `Farmakeiotwra - Feedback (${label})`,
    text: [
      `Answer: ${label}`,
      `Page: ${page}`,
      `Time: ${athensTime.format(at)} (Athens)`,
      '',
      comment,
    ].join('\n'),
  };
}

export async function POST(request: Request): Promise<Response> {
  if (!JSON_CONTENT_TYPE.test((request.headers.get('content-type') ?? '').trim())) {
    return json({ ok: false, error: 'unsupported-media-type' }, 415);
  }
  // Browsers state where a request comes from; refuse other sites' forms and scripts.
  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin' && site !== 'none') {
    return json({ ok: false, error: 'forbidden' }, 403);
  }

  if (!allowed(clientOf(request), Date.now())) {
    return json({ ok: false, error: 'rate-limited' }, 429);
  }

  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'too-large' }, 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }

  const parsed = feedbackSchema.safeParse(payload);
  if (!parsed.success) return json({ ok: false, error: 'invalid' }, 400);
  const comment = cleanComment(parsed.data.comment);
  if (comment === '') return json({ ok: false, error: 'invalid' }, 400);

  const apiKey = process.env['RESEND_API_KEY'];
  const to = process.env['REPORT_EMAIL_TO'];
  const from = process.env['REPORT_EMAIL_FROM'];
  if (!apiKey || !to || !from) return json({ ok: false, error: 'unavailable' }, 503);

  const { subject, text } = feedbackEmail(
    parsed.data.answer,
    parsed.data.page,
    comment,
    new Date(),
  );

  let response: Response;
  try {
    response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
  } catch {
    console.error('feedback: Resend request failed');
    return json({ ok: false, error: 'upstream' }, 502);
  }

  if (!response.ok) {
    // Status only: never the comment, never Resend's reply.
    console.error(`feedback: Resend answered ${response.status}`);
    return json({ ok: false, error: 'upstream' }, 502);
  }
  return json({ ok: true }, 201);
}
