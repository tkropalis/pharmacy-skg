import { GREECE_TIME_ZONE } from '@pharmacy-skg/core';

/** The app shows its stale-data banner after this long (docs/decisions.md, "Stale data"). */
export const STALE_AFTER_HOURS = 36;

/**
 * data/medicines/meta.json has a `checkedAt` too (the last time the ministry's price bulletins
 * were read, update/medicines.ts), so it is listed with the areas.
 */
export const MEDICINES = 'medicines';

/** What an area's meta.json says about when its sources were last read. */
export interface AreaMeta {
  /** The folder name under data/. */
  area: string;
  /** `checkedAt`, or `updatedAt` for a file written before `checkedAt` existed; undefined if neither is a date. */
  checkedAt: string | undefined;
}

export interface StaleArea {
  area: string;
  checkedAt: string | undefined;
  /** Whole hours since the check; undefined when the file has no usable date. */
  ageHours: number | undefined;
}

/** The areas last checked more than `thresholdHours` ago, or with no usable date, oldest first. */
export function staleAreas(
  areas: readonly AreaMeta[],
  now: Date,
  thresholdHours = STALE_AFTER_HOURS,
): StaleArea[] {
  const stale: StaleArea[] = [];
  for (const { area, checkedAt } of areas) {
    const time = checkedAt === undefined ? Number.NaN : Date.parse(checkedAt);
    if (Number.isNaN(time)) {
      stale.push({ area, checkedAt: undefined, ageHours: undefined });
      continue;
    }
    // The app's banner: strictly more than the threshold.
    if (now.getTime() - time > thresholdHours * 3_600_000) {
      stale.push({ area, checkedAt, ageHours: Math.floor((now.getTime() - time) / 3_600_000) });
    }
  }
  return stale.sort(
    (a, b) => (b.ageHours ?? Infinity) - (a.ageHours ?? Infinity) || a.area.localeCompare(b.area),
  );
}

/** What the live site said for one area's meta.json. */
export type LiveMeta =
  | { readonly ok: true; readonly checkedAt: string | undefined }
  | { readonly ok: false; readonly status: number | 'unreachable' };

/** The User-Agent of the live check, which the Vercel Firewall lets read meta.json. */
export const LIVE_USER_AGENT =
  'pharmacy-skg-freshness (+https://github.com/tkropalis/pharmacy-skg)';

/** Reads `<origin>/data/<area>/meta.json` from the live site. Never throws. */
export async function readLiveMeta(
  origin: string,
  area: string,
  doFetch: typeof fetch = fetch,
): Promise<LiveMeta> {
  try {
    const response = await doFetch(new URL(`/data/${area}/meta.json`, origin), {
      headers: { 'User-Agent': LIVE_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const meta = (await response.json()) as { checkedAt?: unknown; updatedAt?: unknown };
    const date = meta.checkedAt ?? meta.updatedAt;
    return { ok: true, checkedAt: typeof date === 'string' ? date : undefined };
  } catch {
    return { ok: false, status: 'unreachable' };
  }
}

/**
 * The areas whose live copy is more than `hours` behind the repository: the data was committed
 * but never deployed (21 Nov to 4 Dec 2026, when Vercel blocked every deploy for 13 days).
 */
export function deployLag(
  repo: readonly AreaMeta[],
  live: ReadonlyMap<string, string | undefined>,
  hours = 6,
): string[] {
  const lagging: string[] = [];
  for (const { area, checkedAt } of repo) {
    if (!live.has(area) || checkedAt === undefined) continue;
    const committed = Date.parse(checkedAt);
    const served = Date.parse(live.get(area) ?? '');
    if (Number.isNaN(committed)) continue;
    if (Number.isNaN(served) || committed - served > hours * 3_600_000) lagging.push(area);
  }
  return lagging.sort();
}

/** A local date and time in Athens, such as "2026-10-22 06:41". */
function athensTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: GREECE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`;
}

/**
 * The text of the one open "stale-data" issue. It holds nothing that changes from day to day
 * (no ages, no run time), so the workflow edits the issue only when the list of areas or an
 * area's last check changes.
 */
export function issueBody(
  stale: readonly StaleArea[],
  total: number,
  workflowUrl: string,
  lagging: readonly string[] = [],
): string {
  const rows = stale.map(
    ({ area, checkedAt }) =>
      `| \`${area}\` | ${checkedAt === undefined ? 'no valid date in meta.json' : athensTime(checkedAt)} |`,
  );
  const lag =
    lagging.length === 0
      ? []
      : [
          `The live site is more than 6 hours behind the repository for ${lagging.map((area) => `\`${area}\``).join(', ')}: the data was committed but not deployed. Check the Vercel deployments.`,
          '',
        ];
  if (stale.length === 0) {
    return [
      ...lag,
      'This issue is kept current by the Stale data workflow and closes by itself when the site is current.',
    ].join('\n');
  }
  return [
    `${stale.length} of ${total} areas were last checked more than ${STALE_AFTER_HOURS} hours ago. The app shows its stale-data banner for them.`,
    '',
    '| Area | Last checked (Athens time) |',
    '| --- | --- |',
    ...rows,
    '',
    ...lag,
    ...(stale.some(({ area }) => area === MEDICINES)
      ? [
          `\`${MEDICINES}\` is the medicine prices, not an area: the ministry's bulletins have not been read since then.`,
          '',
        ]
      : []),
    `Check the latest [Update data runs](${workflowUrl}) for the cause. This issue is kept current by the Stale data workflow and closes by itself when every area is fresh and the site is current.`,
  ].join('\n');
}
