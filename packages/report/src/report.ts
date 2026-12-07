import type {
  Client,
  InspectionResponse,
  SearchAnalyticsResponse,
  SearchRow,
  SitemapEntry,
  SitemapsResponse,
} from './search-console.ts';

export const DEFAULT_SITE = 'sc-domain:farmakeiotwra.gr';
export const ORIGIN = 'https://farmakeiotwra.gr';

/** The pages inspected every day: the home page and the today pages of the two big areas. */
export const INSPECTED_URLS: readonly string[] = [
  `${ORIGIN}/`,
  `${ORIGIN}/efimeries/thessaloniki/`,
  `${ORIGIN}/efimeries/attiki/`,
  `${ORIGIN}/en/duty/thessaloniki/`,
  `${ORIGIN}/en/duty/attiki/`,
];

export interface Metrics {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface DateRow extends Metrics {
  date: string;
}
export interface QueryRow extends Metrics {
  query: string;
}
export interface PageRow extends Metrics {
  page: string;
}
export interface SitemapRow {
  path: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  errors: number;
  warnings: number;
}
export interface InspectionRow {
  url: string;
  verdict: string | null;
  coverageState: string | null;
  indexingState: string | null;
  lastCrawlTime: string | null;
  googleCanonical: string | null;
}

export interface Report {
  site: string;
  generatedAt: string;
  latestDay: string | null;
  day: Metrics;
  baseline7: Metrics;
  byDate: DateRow[];
  topQueries28: QueryRow[];
  topPages28: PageRow[];
  sitemaps: SitemapRow[];
  inspections: InspectionRow[];
  resubmitted: string | null;
}

const ZERO: Metrics = { clicks: 0, impressions: 0, ctr: 0, position: 0 };

function metricsOf(row: SearchRow): Metrics {
  return {
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: row.ctr,
    position: row.position,
  };
}

/** Days as YYYY-MM-DD in UTC arithmetic; Search Console dates are calendar days. */
export function addDays(date: string, days: number): string {
  const moment = new Date(`${date}T00:00:00Z`);
  moment.setUTCDate(moment.getUTCDate() + days);
  return moment.toISOString().slice(0, 10);
}

/** The calendar day in Athens for an instant, as YYYY-MM-DD. */
export function athensDay(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(instant);
}

export function byDateRows(response: SearchAnalyticsResponse): DateRow[] {
  return (response.rows ?? [])
    .map((row) => ({ date: row.keys?.[0] ?? '', ...metricsOf(row) }))
    .filter((row) => row.date !== '')
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The newest date that has data, or null when there is none. */
export function latestDayOf(rows: readonly DateRow[]): string | null {
  return rows.reduce<string | null>(
    (latest, row) => (latest === null || row.date > latest ? row.date : latest),
    null,
  );
}

/** Daily averages: clicks and impressions are averaged, ctr and position are impression weighted. */
export function averageMetrics(rows: readonly Metrics[]): Metrics {
  if (rows.length === 0) return { ...ZERO };
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const weightedPosition = rows.reduce((sum, row) => sum + row.position * row.impressions, 0);
  return {
    clicks: clicks / rows.length,
    impressions: impressions / rows.length,
    ctr: impressions === 0 ? 0 : clicks / impressions,
    position: impressions === 0 ? 0 : weightedPosition / impressions,
  };
}

/** The latest day, the 7 days before it as a daily average, and the 28 days ending on it. */
export function summarizeDates(rows: readonly DateRow[]) {
  const latestDay = latestDayOf(rows);
  if (latestDay === null) {
    return { latestDay, day: { ...ZERO }, baseline7: { ...ZERO }, byDate: [] as DateRow[] };
  }
  const first = addDays(latestDay, -6 - 21);
  const byDate = rows.filter((row) => row.date >= first && row.date <= latestDay);
  const day = byDate.find((row) => row.date === latestDay) ?? { ...ZERO };
  const baselineFrom = addDays(latestDay, -7);
  const baselineDays = byDate.filter((row) => row.date >= baselineFrom && row.date < latestDay);
  return {
    latestDay,
    day: { clicks: day.clicks, impressions: day.impressions, ctr: day.ctr, position: day.position },
    baseline7: averageMetrics(baselineDays),
    byDate,
  };
}

export function topQueries(response: SearchAnalyticsResponse, limit = 25): QueryRow[] {
  return [...(response.rows ?? [])]
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, limit)
    .map((row) => ({ query: row.keys?.[0] ?? '', ...metricsOf(row) }));
}

export function topPages(response: SearchAnalyticsResponse, limit = 25): PageRow[] {
  return [...(response.rows ?? [])]
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, limit)
    .map((row) => ({ page: row.keys?.[0] ?? '', ...metricsOf(row) }));
}

export function sitemapRows(response: SitemapsResponse): SitemapRow[] {
  return (response.sitemap ?? []).map((entry: SitemapEntry) => ({
    path: entry.path,
    lastSubmitted: entry.lastSubmitted ?? null,
    lastDownloaded: entry.lastDownloaded ?? null,
    isPending: entry.isPending ?? false,
    errors: Number(entry.errors ?? 0),
    warnings: Number(entry.warnings ?? 0),
  }));
}

export function inspectionRow(url: string, response: InspectionResponse): InspectionRow {
  const status = response.inspectionResult?.indexStatusResult;
  return {
    url,
    verdict: status?.verdict ?? null,
    coverageState: status?.coverageState ?? null,
    indexingState: status?.indexingState ?? null,
    lastCrawlTime: status?.lastCrawlTime ?? null,
    googleCanonical: status?.googleCanonical ?? null,
  };
}

/** Resubmits a sitemap only when the API lists it. Returns the submitted URL. */
export async function resubmitListedSitemap(
  client: Client,
  listed: readonly SitemapRow[],
  url: string,
): Promise<string> {
  if (!listed.some((sitemap) => sitemap.path === url)) {
    throw new Error(`${url} is not one of the sitemaps Search Console lists`);
  }
  await client.submitSitemap(url);
  return url;
}

export interface BuildOptions {
  site: string;
  now?: Date;
  resubmit?: string | null;
}

/** Runs every read against Search Console and shapes the answers into the report. */
export async function buildReport(client: Client, options: BuildOptions): Promise<Report> {
  const now = options.now ?? new Date();
  const today = athensDay(now);

  const recent = byDateRows(
    await client.searchAnalytics({
      startDate: addDays(today, -10),
      endDate: today,
      dimensions: ['date'],
    }),
  );
  const latestDay = latestDayOf(recent);
  const end = latestDay ?? addDays(today, -3);
  const start = addDays(end, -27);

  const [dated, queries, pages, sitemapsAnswer] = await Promise.all([
    client.searchAnalytics({ startDate: addDays(end, -34), endDate: end, dimensions: ['date'] }),
    client.searchAnalytics({
      startDate: start,
      endDate: end,
      dimensions: ['query'],
      rowLimit: 1000,
    }),
    client.searchAnalytics({
      startDate: start,
      endDate: end,
      dimensions: ['page'],
      rowLimit: 1000,
    }),
    client.listSitemaps(),
  ]);

  const sitemaps = sitemapRows(sitemapsAnswer);
  const inspections: InspectionRow[] = [];
  for (const url of INSPECTED_URLS) {
    inspections.push(inspectionRow(url, await client.inspectUrl(url)));
  }

  const resubmitted = options.resubmit
    ? await resubmitListedSitemap(client, sitemaps, options.resubmit)
    : null;

  const summary = summarizeDates(byDateRows(dated));
  return {
    site: options.site,
    generatedAt: now.toISOString(),
    latestDay: summary.latestDay,
    day: summary.day,
    baseline7: summary.baseline7,
    byDate: summary.byDate,
    topQueries28: topQueries(queries),
    topPages28: topPages(pages),
    sitemaps,
    inspections,
    resubmitted,
  };
}
