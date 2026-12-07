/**
 * The daily report email (decision D32, layout B): the task writes one JSON document, this
 * module checks it and renders a fixed dark layout as HTML, with plain text as the fallback.
 */

export interface Inspection {
  /** The inspected URL's path, such as "/efimeries/attiki/". */
  path: string;
  indexed: boolean;
}

export interface PageCount {
  /** A plain name for a kind of page, such as "Dated duty pages". */
  label: string;
  visitors: number;
}

export interface QueryCount {
  query: string;
  impressions: number;
}

export interface DailyReport {
  /** YYYY-MM-DD, the Athens day reported. */
  date: string;
  visitors: number;
  /** Null while fewer than 7 days of data exist. */
  visitorsAvg7: number | null;
  pageviews: number;
  directions: number;
  calls: number;
  openApp: number;
  googleReferrals: number;
  googleReferralsAvg7: number | null;
  inspections: Inspection[];
  /** Each fired alert written as the thing to do. */
  todo: string[];
  topPages: PageCount[];
  /** Search Console, last 28 days. */
  topQueries: QueryCount[];
  /** Thumbs on the "Did this help?" bar yesterday (decision D33); 0 when none. */
  feedbackShown: number;
  feedbackUp: number;
  feedbackDown: number;
  feedbackClosed: number;
  /** The sitemap resubmit or the pull request link. */
  actions: string[];
  /** "Search Console: <error line>" for each source that failed. */
  failed: string[];
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export const MAX_INSPECTIONS = 5;
export const MAX_TOP = 3;
export const MAX_TODO_LENGTH = 120;

// Validation

type Json = Record<string, unknown>;

function fail(path: string, problem: string): never {
  throw new Error(`${path} ${problem}`);
}

function objectAt(value: unknown, path: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'must be an object');
  }
  return value as Json;
}

function stringAt(value: unknown, path: string): string {
  if (typeof value !== 'string') fail(path, 'must be a string');
  if (value.trim() === '') fail(path, 'must not be empty');
  return value;
}

function countAt(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(path, 'must be a number of 0 or more');
  }
  return value;
}

function averageAt(value: unknown, path: string): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(path, 'must be a number of 0 or more, or null');
  }
  return value;
}

function listAt(value: unknown, path: string, max = Infinity): unknown[] {
  if (!Array.isArray(value)) fail(path, 'must be an array');
  if (value.length > max) fail(path, `must have at most ${max} items`);
  return value;
}

function stringsAt(value: unknown, path: string, maxLength = Infinity): string[] {
  return listAt(value, path).map((item, i) => {
    const text = stringAt(item, `${path}[${i}]`);
    if (text.length > maxLength) fail(`${path}[${i}]`, `must be at most ${maxLength} characters`);
    return text;
  });
}

function dateAt(value: unknown, path: string): string {
  const text = stringAt(value, path);
  const time = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN;
  const valid = !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
  if (!valid) fail(path, 'must be a date as YYYY-MM-DD');
  return text;
}

/** Checks a parsed JSON value against the report shape; throws naming the first bad field. */
export function parseDailyReport(value: unknown): DailyReport {
  const report = objectAt(value, 'report');
  return {
    date: dateAt(report.date, 'date'),
    visitors: countAt(report.visitors, 'visitors'),
    visitorsAvg7: averageAt(report.visitorsAvg7, 'visitorsAvg7'),
    pageviews: countAt(report.pageviews, 'pageviews'),
    directions: countAt(report.directions, 'directions'),
    calls: countAt(report.calls, 'calls'),
    openApp: countAt(report.openApp, 'openApp'),
    googleReferrals: countAt(report.googleReferrals, 'googleReferrals'),
    googleReferralsAvg7: averageAt(report.googleReferralsAvg7, 'googleReferralsAvg7'),
    inspections: listAt(report.inspections, 'inspections', MAX_INSPECTIONS).map((item, i) => {
      const path = `inspections[${i}]`;
      const inspection = objectAt(item, path);
      if (typeof inspection.indexed !== 'boolean') fail(`${path}.indexed`, 'must be true or false');
      return { path: stringAt(inspection.path, `${path}.path`), indexed: inspection.indexed };
    }),
    todo: stringsAt(report.todo, 'todo', MAX_TODO_LENGTH),
    topPages: listAt(report.topPages, 'topPages', MAX_TOP).map((item, i) => {
      const page = objectAt(item, `topPages[${i}]`);
      return {
        label: stringAt(page.label, `topPages[${i}].label`),
        visitors: countAt(page.visitors, `topPages[${i}].visitors`),
      };
    }),
    topQueries: listAt(report.topQueries, 'topQueries', MAX_TOP).map((item, i) => {
      const query = objectAt(item, `topQueries[${i}]`);
      return {
        query: stringAt(query.query, `topQueries[${i}].query`),
        impressions: countAt(query.impressions, `topQueries[${i}].impressions`),
      };
    }),
    feedbackShown: countAt(report.feedbackShown, 'feedbackShown'),
    feedbackUp: countAt(report.feedbackUp, 'feedbackUp'),
    feedbackDown: countAt(report.feedbackDown, 'feedbackDown'),
    feedbackClosed: countAt(report.feedbackClosed, 'feedbackClosed'),
    actions: stringsAt(report.actions, 'actions'),
    failed: stringsAt(report.failed, 'failed'),
  };
}

// Words and numbers

/** "06/12/26" from "2026-12-06". */
export function shortDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${(year ?? '').slice(2)}`;
}

/** The fixed subject: "Farmakeiotwra - Daily Usage Report (06/12/26)". */
export function subjectOf(report: DailyReport): string {
  return `Farmakeiotwra - Daily Usage Report (${shortDate(report.date)})`;
}

const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const formatNumber = (value: number) => numberFormat.format(value);

export type Tone = 'good' | 'check' | 'muted';

/** Green at or above the average, amber under half of it, muted in between. */
export function toneAgainst(value: number, average: number): Tone {
  if (value >= average) return 'good';
  if (value < average / 2) return 'check';
  return 'muted';
}

interface Tile {
  label: string;
  figure: string;
  figureTone?: Tone;
  line?: string;
  lineTone: Tone;
}

function tilesOf(report: DailyReport): Tile[] {
  const indexed = report.inspections.filter((inspection) => inspection.indexed).length;
  const total = report.inspections.length;
  const against = (value: number, avg: number | null): Pick<Tile, 'line' | 'lineTone'> =>
    avg === null
      ? { lineTone: 'muted' }
      : { line: `avg ${formatNumber(avg)}`, lineTone: toneAgainst(value, avg) };
  return [
    {
      label: 'Visitors',
      figure: formatNumber(report.visitors),
      ...against(report.visitors, report.visitorsAvg7),
    },
    {
      label: 'Reached a pharmacy',
      figure: formatNumber(report.directions + report.calls),
      line: `${formatNumber(report.directions)} directions, ${formatNumber(report.calls)} calls`,
      lineTone: 'muted',
    },
    {
      label: 'From Google',
      figure: formatNumber(report.googleReferrals),
      ...against(report.googleReferrals, report.googleReferralsAvg7),
    },
    {
      label: 'Google indexed',
      figure: `${indexed}/${total}`,
      figureTone: indexed < total ? 'check' : 'good',
      line: 'key pages',
      lineTone: 'muted',
    },
  ];
}

// HTML

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char);
}

const PAGE = '#0e1512';
const TILE = '#151d19';
const RULE = '#26322c';
const INK = '#e4ece7';
const MUTED = '#a0b2a9';
const GREEN = '#43c584';
const AMBER = '#e7b75a';
const TODO_BG = '#2a2414';
const TODO_INK = '#f1d08f';
const TONES: Record<Tone, string> = { good: GREEN, check: AMBER, muted: MUTED };
const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const NUMS = 'font-variant-numeric: tabular-nums;';
const SMALL = `font-size: 11px; line-height: 15px; color: ${MUTED};`;
const TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

const PULL_REQUEST = /https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/(\d+)/;

/**
 * Escapes free text and keeps mail clients from autolinking it: a scheme's slashes and a dot
 * between letters sit in their own span, and every path is wrapped in a span.
 */
function plainHtml(text: string): string {
  return escapeHtml(text)
    .replace(/:\/\//g, ':<span>//</span>')
    .replace(/([A-Za-z])\.([A-Za-z])/g, '$1<span>.</span>$2')
    .replace(/(^|\s)(\/[^\s<]*)/g, '$1<span>$2</span>');
}

/** An action: a pull request link becomes the one anchor in the email, the rest stays plain. */
function actionHtml(action: string): string {
  const match = PULL_REQUEST.exec(action);
  if (!match) return plainHtml(action);
  const before = action.slice(0, match.index);
  const after = action.slice(match.index + match[0].length);
  const link = `<a href="${escapeHtml(match[0])}" style="color: ${GREEN}; text-decoration: underline;">PR #${match[1]}</a>`;
  return `${plainHtml(before)}${link}${plainHtml(after)}`;
}

const STYLE = `
:root { color-scheme: dark; supported-color-schemes: dark; }
body { margin: 0; padding: 0; background-color: ${PAGE}; }
a[x-apple-data-detectors], .plain a { color: inherit !important; text-decoration: none !important; }`;

function tileHtml(tile: Tile): string {
  const figureColour = tile.figureTone ? TONES[tile.figureTone] : INK;
  const line = tile.line
    ? `<div style="font-size: 11px; line-height: 15px; color: ${TONES[tile.lineTone]}; ${NUMS}">${escapeHtml(tile.line)}</div>`
    : '<div style="font-size: 11px; line-height: 15px;">&nbsp;</div>';
  return `<table ${TABLE} bgcolor="${TILE}" style="background-color: ${TILE}; border-radius: 10px; border-collapse: separate;">
<tr><td style="padding: 10px;">
<div style="${SMALL}">${escapeHtml(tile.label)}</div>
<div style="font-size: 24px; line-height: 30px; font-weight: 600; color: ${figureColour}; ${NUMS}">${escapeHtml(tile.figure)}</div>
${line}
</td></tr>
</table>`;
}

function tilesHtml(tiles: readonly Tile[]): string {
  const rows: string[] = [];
  for (let i = 0; i < tiles.length; i += 2) {
    const left = tiles[i];
    const right = tiles[i + 1];
    const bottom = i + 2 < tiles.length ? 8 : 0;
    rows.push(`<tr>
<td width="50%" valign="top" style="width: 50%; padding: 0 4px ${bottom}px 0;">${left ? tileHtml(left) : ''}</td>
<td width="50%" valign="top" style="width: 50%; padding: 0 0 ${bottom}px 4px;">${right ? tileHtml(right) : ''}</td>
</tr>`);
  }
  return `<table ${TABLE} style="border-collapse: collapse;">
${rows.join('\n')}
</table>`;
}

function boxHtml(lines: readonly string[], background: string, colour: string): string {
  const body = lines
    .map(
      (line) =>
        `<div class="plain" style="font-size: 14px; line-height: 20px; color: ${colour}; word-break: break-word;">${plainHtml(line)}</div>`,
    )
    .join('\n');
  return `<tr><td style="padding: 8px 0 0 0;">
<table ${TABLE} bgcolor="${background}" style="background-color: ${background}; border-radius: 10px; border-collapse: separate;">
<tr><td style="padding: 10px 12px;">
${body}
</td></tr>
</table>
</td></tr>`;
}

type ListRow = readonly [name: string, value: number];

function listHtml(label: string, rows: readonly ListRow[]): string {
  const body =
    rows.length === 0
      ? `<tr><td style="padding: 6px 0; font-size: 14px; line-height: 20px; color: ${MUTED};">None</td></tr>`
      : rows
          .map(([name, value], i) => {
            const border = i === 0 ? '' : `border-top: 1px solid ${RULE};`;
            return `<tr>
<td class="plain" width="100%" style="width: 100%; padding: 6px 12px 6px 0; ${border} font-size: 14px; line-height: 20px; color: ${INK}; word-break: break-word;">${plainHtml(name)}</td>
<td align="right" style="width: 48px; min-width: 48px; padding: 6px 0; ${border} font-size: 14px; line-height: 20px; color: ${INK}; ${NUMS} white-space: nowrap; text-align: right;">${escapeHtml(formatNumber(value))}</td>
</tr>`;
          })
          .join('\n');
  return `<tr><td style="padding: 14px 0 0 0;">
<div style="border-top: 1px solid ${RULE}; padding-top: 12px; ${SMALL}">${escapeHtml(label)}</div>
<table ${TABLE} style="border-collapse: collapse; margin-top: 4px;">
${body}
</table>
</td></tr>`;
}

const pageRows = (report: DailyReport): ListRow[] =>
  report.topPages.map((page) => [page.label, page.visitors]);
const queryRows = (report: DailyReport): ListRow[] =>
  report.topQueries.map((query) => [query.query, query.impressions]);
/** Shown but neither answered nor closed: the person left or scrolled on. */
export const feedbackIgnored = (report: DailyReport): number =>
  Math.max(
    0,
    report.feedbackShown - report.feedbackUp - report.feedbackDown - report.feedbackClosed,
  );

const feedbackRows = (report: DailyReport): ListRow[] => [
  ['Shown', report.feedbackShown],
  ['Helpful', report.feedbackUp],
  ['Not helpful', report.feedbackDown],
  ['Closed', report.feedbackClosed],
  ['Ignored', feedbackIgnored(report)],
];

export function renderHtml(report: DailyReport): string {
  const footer =
    report.actions.length > 0 ? report.actions.map(actionHtml).join('; ') : 'No action taken';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escapeHtml(subjectOf(report))}</title>
<style>${STYLE}
</style>
</head>
<body bgcolor="${PAGE}" style="margin: 0; padding: 0; background-color: ${PAGE}; -webkit-text-size-adjust: 100%;">
<table ${TABLE} bgcolor="${PAGE}" style="background-color: ${PAGE}; border-collapse: collapse;">
<tr><td align="center" style="padding: 20px 16px 28px 16px;">
<table ${TABLE} style="width: 100%; max-width: 480px; border-collapse: collapse; font-family: ${FONT};">
<tr><td style="padding: 0 0 12px 0;">
<table ${TABLE} style="border-collapse: collapse;">
<tr>
<td style="font-size: 15px; line-height: 20px; font-weight: 600; color: ${GREEN};">farmakeiotwra</td>
<td align="right" style="font-size: 13px; line-height: 20px; color: ${MUTED}; ${NUMS} white-space: nowrap; text-align: right;">${escapeHtml(shortDate(report.date))}</td>
</tr>
</table>
</td></tr>
<tr><td>${tilesHtml(tilesOf(report))}</td></tr>
${report.todo.length > 0 ? boxHtml(report.todo, TODO_BG, TODO_INK) : ''}
${report.failed.length > 0 ? boxHtml(report.failed, TILE, MUTED) : ''}
${listHtml('Top pages', pageRows(report))}
${listHtml('Google search, 28 days', queryRows(report))}
${listHtml('Feedback', feedbackRows(report))}
<tr><td style="padding: 14px 0 0 0;">
<div class="plain" style="border-top: 1px solid ${RULE}; padding-top: 12px; ${SMALL} word-break: break-word;">${footer}</div>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}

// Plain text

function listText(label: string, rows: readonly ListRow[]): string[] {
  if (rows.length === 0) return [label, 'None'];
  const values = rows.map(([, value]) => formatNumber(value));
  const nameWidth = Math.max(...rows.map(([name]) => name.length));
  const valueWidth = Math.max(...values.map((value) => value.length));
  return [
    label,
    ...rows.map(
      ([name], i) => `${name.padEnd(nameWidth)}  ${(values[i] ?? '').padStart(valueWidth)}`,
    ),
  ];
}

export function renderText(report: DailyReport): string {
  const tiles = tilesOf(report).map((tile) =>
    tile.line ? `${tile.label} ${tile.figure} (${tile.line})` : `${tile.label} ${tile.figure}`,
  );
  const blocks: string[][] = [[`farmakeiotwra  ${shortDate(report.date)}`], tiles];
  if (report.todo.length > 0) blocks.push(report.todo);
  if (report.failed.length > 0) blocks.push(report.failed);
  blocks.push(listText('Top pages', pageRows(report)));
  blocks.push(listText('Google search, 28 days', queryRows(report)));
  blocks.push(listText('Feedback', feedbackRows(report)));
  blocks.push([report.actions.length > 0 ? report.actions.join('; ') : 'No action taken']);
  return `${blocks.map((block) => block.join('\n')).join('\n\n')}\n`;
}

/** The subject, HTML and plain text of one report. */
export function renderEmail(report: DailyReport): RenderedEmail {
  return { subject: subjectOf(report), html: renderHtml(report), text: renderText(report) };
}
