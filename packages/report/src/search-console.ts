const BASE = 'https://searchconsole.googleapis.com';
const REQUEST_TIMEOUT_MS = 15_000;

export interface SearchRow {
  readonly keys?: readonly string[];
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
}

export interface SearchAnalyticsResponse {
  readonly rows?: readonly SearchRow[];
}

export interface SitemapEntry {
  readonly path: string;
  readonly lastSubmitted?: string;
  readonly lastDownloaded?: string;
  readonly isPending?: boolean;
  readonly errors?: string | number;
  readonly warnings?: string | number;
}

export interface SitemapsResponse {
  readonly sitemap?: readonly SitemapEntry[];
}

export interface InspectionResponse {
  readonly inspectionResult?: {
    readonly indexStatusResult?: {
      readonly verdict?: string;
      readonly coverageState?: string;
      readonly indexingState?: string;
      readonly lastCrawlTime?: string;
      readonly googleCanonical?: string;
    };
  };
}

export interface QueryBody {
  readonly startDate: string;
  readonly endDate: string;
  readonly dimensions: readonly string[];
  readonly rowLimit?: number;
  readonly dataState?: 'final' | 'all';
}

export interface Client {
  searchAnalytics(body: QueryBody): Promise<SearchAnalyticsResponse>;
  listSitemaps(): Promise<SitemapsResponse>;
  submitSitemap(feedpath: string): Promise<void>;
  inspectUrl(url: string): Promise<InspectionResponse>;
}

/** A Search Console API client for one property. The token is only ever sent, never printed. */
export function createClient(site: string, token: string, fetchImpl: typeof fetch = fetch): Client {
  const siteId = encodeURIComponent(site);

  async function call(method: string, path: string, label: string, body?: unknown) {
    const response = await fetchImpl(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${label} answered ${response.status}`);
    return response;
  }

  return {
    async searchAnalytics(body) {
      const response = await call(
        'POST',
        `/webmasters/v3/sites/${siteId}/searchAnalytics/query`,
        'searchAnalytics.query',
        { ...body, dataState: 'final' },
      );
      return (await response.json()) as SearchAnalyticsResponse;
    },
    async listSitemaps() {
      const response = await call(
        'GET',
        `/webmasters/v3/sites/${siteId}/sitemaps`,
        'sitemaps.list',
      );
      return (await response.json()) as SitemapsResponse;
    },
    async submitSitemap(feedpath) {
      await call(
        'PUT',
        `/webmasters/v3/sites/${siteId}/sitemaps/${encodeURIComponent(feedpath)}`,
        'sitemaps.submit',
      );
    },
    async inspectUrl(url) {
      const response = await call(
        'POST',
        '/v1/urlInspection/index:inspect',
        'urlInspection.inspect',
        {
          inspectionUrl: url,
          siteUrl: site,
          languageCode: 'el',
        },
      );
      return (await response.json()) as InspectionResponse;
    },
  };
}
