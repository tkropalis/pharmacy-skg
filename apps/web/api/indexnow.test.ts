import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { handle, HOURS, INDEXNOW_KEY, todayUrls } from './indexnow.ts';

const env = { CRON_SECRET: 's3cret' };

function cron(secret = env.CRON_SECRET): Request {
  return new Request('https://example.test/api/indexnow', {
    headers: { authorization: `Bearer ${secret}` },
  });
}

const index = {
  schemaVersion: 1,
  cities: [
    { id: 'thessaloniki', duties: { from: '2026-12-01', to: '2026-12-10' } },
    { id: 'corfu', duties: null },
    { id: 'attiki', duties: { from: '2026-12-04', to: '2026-12-08' } },
  ],
};

/** The site's index first, then IndexNow's answer. */
function mockFetch(indexNowStatus = 200) {
  return vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(index))
    .mockResolvedValueOnce(new Response(null, { status: indexNowStatus }));
}

// 17:45 UTC on 4 Dec 2026 is 19:45 in Athens; 04:45 UTC on 4 Jul is 07:45 (summer).
const evening = new Date('2026-12-04T17:45:00Z');

describe('GET /api/indexnow', () => {
  it('sends each city’s page for today, in both languages, at its hours', async () => {
    const doFetch = mockFetch();
    const response = await handle(cron(), env, evening, doFetch);
    expect(response.status).toBe(200);

    const [indexUrl, indexInit] = doFetch.mock.calls[0] ?? [];
    expect(indexUrl).toBe('https://farmakeiotwra.gr/data/index.json');
    expect(new Headers(indexInit?.headers).get('user-agent')).toMatch(/^pharmacy-skg-freshness/);

    const [url, init] = doFetch.mock.calls[1] ?? [];
    expect(url).toBe('https://api.indexnow.org/indexnow');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      host: 'farmakeiotwra.gr',
      key: INDEXNOW_KEY,
      keyLocation: `https://farmakeiotwra.gr/${INDEXNOW_KEY}.txt`,
      urlList: [
        'https://farmakeiotwra.gr/efimeries/thessaloniki/',
        'https://farmakeiotwra.gr/en/duty/thessaloniki/',
        'https://farmakeiotwra.gr/efimeries/attiki/',
        'https://farmakeiotwra.gr/en/duty/attiki/',
      ],
    });
  });

  it('runs after the midnight rebuild and the two data updates, summer and winter', async () => {
    expect(HOURS).toEqual([0, 7, 19]);
    const summer = mockFetch();
    await handle(cron(), env, new Date('2026-07-04T04:45:00Z'), summer);
    expect(summer).toHaveBeenCalledTimes(2);

    const idle = vi.fn<typeof fetch>();
    const response = await handle(cron(), env, new Date('2026-12-04T10:45:00Z'), idle);
    expect(response.status).toBe(200);
    expect(idle).not.toHaveBeenCalled();
  });

  it('refuses a request without the cron secret', async () => {
    const doFetch = vi.fn<typeof fetch>();
    expect((await handle(cron('wrong'), env, evening, doFetch)).status).toBe(401);
    expect((await handle(cron(), {}, evening, doFetch)).status).toBe(401);
    expect(doFetch).not.toHaveBeenCalled();
  });

  it('reports a refusal from IndexNow or the site', async () => {
    expect((await handle(cron(), env, evening, mockFetch(403))).status).toBe(502);
    const down = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 429 }));
    expect((await handle(cron(), env, evening, down)).status).toBe(502);
    expect(down).toHaveBeenCalledOnce();
  });

  it('uses the public origin from the environment', () => {
    expect(todayUrls('https://example.test', [{ id: 'kilkis', duties: {} }])).toEqual([
      'https://example.test/efimeries/kilkis/',
      'https://example.test/en/duty/kilkis/',
    ]);
  });

  it('has its key file on the site, as IndexNow checks', () => {
    const file = new URL(`../public/${INDEXNOW_KEY}.txt`, import.meta.url);
    expect(readFileSync(file, 'utf8')).toBe(INDEXNOW_KEY);
  });
});
