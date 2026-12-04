import { describe, expect, it, vi } from 'vitest';
import { athensHour, handle, JOBS } from './cron.ts';

const env = { CRON_SECRET: 's3cret', GITHUB_ACTIONS_TOKEN: 'gh-token' };

function cron(schedule: string, secret = env.CRON_SECRET): Request {
  return new Request('https://example.test/api/cron', {
    headers: { authorization: `Bearer ${secret}`, 'x-vercel-cron-schedule': schedule },
  });
}

const dispatched = () => new Response(null, { status: 204 });

// 04:20 UTC on 4 Dec 2026 is 06:20 in Athens (winter); 03:20 UTC on 4 Jul is 06:20 (summer).
const winterMorning = new Date('2026-12-04T04:20:00Z');
const summerMorning = new Date('2026-07-04T03:20:00Z');

describe('GET /api/cron', () => {
  it('starts Update data at 06:20 and 18:20 in Athens, summer and winter', async () => {
    for (const now of [winterMorning, summerMorning, new Date('2026-12-04T16:20:00Z')]) {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(dispatched());
      const response = await handle(cron('20 * * * *'), env, now, fetchMock);
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledOnce();
      const [url, init] = fetchMock.mock.calls[0] ?? [];
      expect(url).toBe(
        'https://api.github.com/repos/tkropalis/pharmacy-skg/actions/workflows/update-data.yml/dispatches',
      );
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({ ref: 'master' });
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer gh-token');
    }
  });

  it('starts the rebuild only at midnight in Athens', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(dispatched());
    await handle(cron('5 * * * *'), env, new Date('2026-12-03T22:05:00Z'), fetchMock);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/workflows/rebuild.yml/');

    const idle = vi.fn<typeof fetch>();
    const response = await handle(cron('5 * * * *'), env, winterMorning, idle);
    expect(response.status).toBe(200);
    expect(idle).not.toHaveBeenCalled();
  });

  it('does nothing in the other hours', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const response = await handle(
      cron('20 * * * *'),
      env,
      new Date('2026-12-04T09:20:00Z'),
      fetchMock,
    );
    expect(response.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses requests without the cron secret, and everything when none is set', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    expect((await handle(cron('20 * * * *', 'guess'), env, winterMorning, fetchMock)).status).toBe(
      401,
    );
    const noSecret = { GITHUB_ACTIONS_TOKEN: 'gh-token' };
    expect((await handle(cron('20 * * * *', ''), noSecret, winterMorning, fetchMock)).status).toBe(
      401,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a schedule it does not know', async () => {
    expect((await handle(cron('* * * * *'), env, winterMorning, vi.fn())).status).toBe(400);
  });

  it('answers 503 without a GitHub token, so the GitHub schedule stays the fallback', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const response = await handle(
      cron('20 * * * *'),
      { CRON_SECRET: 's3cret' },
      winterMorning,
      fetchMock,
    );
    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 502 when GitHub refuses or does not answer', async () => {
    const refused = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 403 }));
    expect((await handle(cron('20 * * * *'), env, winterMorning, refused)).status).toBe(502);
    const down = vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout'));
    expect((await handle(cron('20 * * * *'), env, winterMorning, down)).status).toBe(502);
  });

  it('has a job for each schedule, and reads the hour in Athens', () => {
    expect(Object.values(JOBS).map((job) => job.workflow)).toEqual([
      'update-data.yml',
      'rebuild.yml',
    ]);
    expect(athensHour(new Date('2026-12-03T22:30:00Z'))).toBe(0);
    expect(athensHour(new Date('2026-07-04T21:30:00Z'))).toBe(0);
  });
});
