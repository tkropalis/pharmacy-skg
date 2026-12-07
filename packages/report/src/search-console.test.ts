import { describe, expect, it } from 'vitest';
import { createClient } from './search-console.ts';

describe('createClient', () => {
  it('names the endpoint and status on failure, never the token', async () => {
    const fetchMock = (async () => new Response('denied', { status: 403 })) as typeof fetch;
    const client = createClient('sc-domain:farmakeiotwra.gr', 'secret-token', fetchMock);
    const error = await client.listSitemaps().catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('sitemaps.list answered 403');
    expect((error as Error).message).not.toContain('secret-token');
  });

  it('encodes the site and the feed path and asks for final data', async () => {
    const seen: { url: string; method: string | undefined; body: string | undefined }[] = [];
    const fetchMock = (async (url: string, init?: RequestInit) => {
      seen.push({ url, method: init?.method, body: init?.body as string | undefined });
      return Response.json({});
    }) as unknown as typeof fetch;
    const client = createClient('sc-domain:farmakeiotwra.gr', 't', fetchMock);
    await client.searchAnalytics({ startDate: 'a', endDate: 'b', dimensions: ['date'] });
    await client.submitSitemap('https://farmakeiotwra.gr/sitemap.xml');
    expect(seen[0]?.url).toBe(
      'https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Afarmakeiotwra.gr/searchAnalytics/query',
    );
    expect(JSON.parse(seen[0]?.body ?? '{}').dataState).toBe('final');
    expect(seen[1]?.method).toBe('PUT');
    expect(seen[1]?.url).toContain('/sitemaps/https%3A%2F%2Ffarmakeiotwra.gr%2Fsitemap.xml');
  });
});
