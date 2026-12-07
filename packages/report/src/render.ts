/**
 * The daily report email (decision D32): the task writes one JSON document, this module checks
 * it and renders a fixed layout, as HTML for the mail client and plain text as the fallback.
 */

export type Align = 'left' | 'right';

export interface ReportRow {
  label: string;
  value: string;
  /** Muted text beside the value, such as "7-day avg 25.7". */
  compare?: string;
}

export interface ReportTable {
  columns: string[];
  rows: string[][];
  align?: Align[];
}

export interface ReportSection {
  title: string;
  /** One line under the title. */
  note?: string;
  rows?: ReportRow[];
  table?: ReportTable;
  /** Set when the source failed: its error line, shown instead of rows and table. */
  failed?: string;
}

export interface DailyReport {
  /** YYYY-MM-DD, the Athens day reported. */
  date: string;
  visitors: number;
  pageviews: number;
  googleReferrals: number;
  /** One plain sentence each; empty when none fired. */
  alerts: string[];
  /** The sitemap resubmit or the pull request link; empty when none. */
  actions: string[];
  sections: ReportSection[];
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export const SITE_NAME = 'farmakeiotwra.gr';

// Validation

type Json = Record<string, unknown>;

function fail(path: string, problem: string): never {
  throw new Error(`${path} ${problem}`);
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectAt(value: unknown, path: string): Json {
  if (!isObject(value)) fail(path, 'must be an object');
  return value;
}

function stringAt(value: unknown, path: string): string {
  if (typeof value !== 'string') fail(path, 'must be a string');
  if (value.trim() === '') fail(path, 'must not be empty');
  return value;
}

function optionalStringAt(value: unknown, path: string): string | undefined {
  return value === undefined ? undefined : stringAt(value, path);
}

function countAt(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(path, 'must be a number of 0 or more');
  }
  return value;
}

function arrayAt(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, 'must be an array');
  return value;
}

function stringsAt(value: unknown, path: string): string[] {
  return arrayAt(value, path).map((item, i) => stringAt(item, `${path}[${i}]`));
}

function dateAt(value: unknown, path: string): string {
  const text = stringAt(value, path);
  const time = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN;
  const valid = !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
  if (!valid) fail(path, 'must be a date as YYYY-MM-DD');
  return text;
}

function rowAt(value: unknown, path: string): ReportRow {
  const row = objectAt(value, path);
  const compare = optionalStringAt(row.compare, `${path}.compare`);
  return {
    label: stringAt(row.label, `${path}.label`),
    value: stringAt(row.value, `${path}.value`),
    ...(compare === undefined ? {} : { compare }),
  };
}

function tableAt(value: unknown, path: string): ReportTable {
  const table = objectAt(value, path);
  const columns = stringsAt(table.columns, `${path}.columns`);
  if (columns.length === 0) fail(`${path}.columns`, 'must not be empty');
  const rows = arrayAt(table.rows, `${path}.rows`).map((row, i) => {
    const cellsPath = `${path}.rows[${i}]`;
    const cells = arrayAt(row, cellsPath).map((cell, j) => {
      if (typeof cell !== 'string') fail(`${cellsPath}[${j}]`, 'must be a string');
      return cell;
    });
    if (cells.length !== columns.length) fail(cellsPath, `must have ${columns.length} cells`);
    return cells;
  });
  if (table.align === undefined) return { columns, rows };
  const align = arrayAt(table.align, `${path}.align`).map((item, i) => {
    if (item !== 'left' && item !== 'right') fail(`${path}.align[${i}]`, 'must be left or right');
    return item;
  });
  if (align.length !== columns.length) fail(`${path}.align`, `must have ${columns.length} items`);
  return { columns, rows, align };
}

function sectionAt(value: unknown, path: string): ReportSection {
  const section = objectAt(value, path);
  const title = stringAt(section.title, `${path}.title`);
  const note = optionalStringAt(section.note, `${path}.note`);
  const failed = optionalStringAt(section.failed, `${path}.failed`);
  const rows =
    section.rows === undefined
      ? undefined
      : arrayAt(section.rows, `${path}.rows`).map((row, i) => rowAt(row, `${path}.rows[${i}]`));
  const table = section.table === undefined ? undefined : tableAt(section.table, `${path}.table`);
  if (failed === undefined && rows === undefined && table === undefined) {
    fail(path, 'needs rows, a table or failed');
  }
  return {
    title,
    ...(note === undefined ? {} : { note }),
    ...(rows === undefined ? {} : { rows }),
    ...(table === undefined ? {} : { table }),
    ...(failed === undefined ? {} : { failed }),
  };
}

/** Checks a parsed JSON value against the report shape; throws naming the first bad field. */
export function parseDailyReport(value: unknown): DailyReport {
  const report = objectAt(value, 'report');
  return {
    date: dateAt(report.date, 'date'),
    visitors: countAt(report.visitors, 'visitors'),
    pageviews: countAt(report.pageviews, 'pageviews'),
    googleReferrals: countAt(report.googleReferrals, 'googleReferrals'),
    alerts: stringsAt(report.alerts, 'alerts'),
    actions: stringsAt(report.actions, 'actions'),
    sections: arrayAt(report.sections, 'sections').map((section, i) =>
      sectionAt(section, `sections[${i}]`),
    ),
  };
}

// Words and numbers

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function partsOf(date: string): { day: number; month: number; year: number; weekday: number } {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { day, month: month - 1, year, weekday };
}

/** "6 Dec", for the subject. */
export function shortDate(date: string): string {
  const { day, month } = partsOf(date);
  return `${day} ${(MONTHS[month] ?? '').slice(0, 3)}`;
}

/** "Saturday 6 December 2026", for the header. */
export function longDate(date: string): string {
  const { day, month, year, weekday } = partsOf(date);
  return `${WEEKDAYS[weekday]} ${day} ${MONTHS[month]} ${year}`;
}

const count = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const formatCount = (value: number) => count.format(value);

/** The fixed subject: "farmakeiotwra.gr, 6 Dec: 35 visitors, 1 from Google". No markers. */
export function subjectOf(report: DailyReport): string {
  const visitors = `${formatCount(report.visitors)} visitor${report.visitors === 1 ? '' : 's'}`;
  const google = `${formatCount(report.googleReferrals)} from Google`;
  return `${SITE_NAME}, ${shortDate(report.date)}: ${visitors}, ${google}`;
}

// HTML

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char);
}

const INK = '#1c1c1c';
const MUTED = '#6b6b6b';
const RULE = '#e3e3e3';
const TINT = '#f3f3f1';
const PAPER = '#ffffff';
const ACCENT = '#0a7d45';
const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const NUMS = 'font-variant-numeric: tabular-nums;';

// Overrides for clients that honour prefers-color-scheme; the inline colours are the fallback.
const DARK_CSS = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) {
  .paper { background-color: #141414 !important; }
  .ink { color: #ececec !important; }
  .muted { color: #a3a3a3 !important; }
  .rule { border-color: #2e2e2e !important; }
  .tint { background-color: #222222 !important; }
  .accent { color: #5cc795 !important; }
}`;

const NUMERIC = /^[-+]?[\d.,\s%]+$/;

/** A column is right-aligned when told so, or, without align, when every cell is a number. */
function alignmentsOf(table: ReportTable): Align[] {
  if (table.align) return table.align;
  return table.columns.map((_, j) => {
    const cells = table.rows.map((row) => row[j] ?? '').filter((cell) => cell.trim() !== '');
    return cells.length > 0 && cells.every((cell) => NUMERIC.test(cell)) ? 'right' : 'left';
  });
}

/** Escapes text and turns plain https links into anchors. */
function linkify(text: string): string {
  return text
    .split(/(https?:\/\/[^\s<>"]+)/)
    .map((part, i) =>
      i % 2 === 1
        ? `<a class="accent" href="${escapeHtml(part)}" style="color: ${ACCENT}; text-decoration: underline;">${escapeHtml(part)}</a>`
        : escapeHtml(part),
    )
    .join('');
}

function figureHtml(value: number, label: string): string {
  return `<td valign="top" style="padding: 0 16px 0 0; width: 33%;">
<div class="ink" style="font-size: 30px; line-height: 36px; font-weight: 600; color: ${INK}; ${NUMS}">${escapeHtml(formatCount(value))}</div>
<div class="muted" style="font-size: 13px; line-height: 18px; color: ${MUTED};">${escapeHtml(label)}</div>
</td>`;
}

function rowsHtml(rows: readonly ReportRow[]): string {
  const body = rows
    .map((row, i) => {
      const border = i === 0 ? '' : `border-top: 1px solid ${RULE};`;
      const compare = row.compare
        ? `<div class="muted" style="font-size: 12px; line-height: 16px; color: ${MUTED}; ${NUMS}">${escapeHtml(row.compare)}</div>`
        : '';
      return `<tr>
<td class="ink rule" valign="top" style="padding: 8px 12px 8px 0; ${border} font-size: 15px; line-height: 20px; color: ${INK};">${escapeHtml(row.label)}</td>
<td class="ink rule" valign="top" align="right" style="padding: 8px 0; ${border} text-align: right; font-size: 15px; line-height: 20px; color: ${INK}; ${NUMS} white-space: nowrap;">${escapeHtml(row.value)}${compare}</td>
</tr>`;
    })
    .join('\n');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse;">
${body}
</table>`;
}

function tableHtml(table: ReportTable): string {
  const align = alignmentsOf(table);
  const cellStyle = (j: number) =>
    `text-align: ${align[j]}; padding: 7px ${j === table.columns.length - 1 ? 0 : 12}px 7px 0;`;
  const head = table.columns
    .map(
      (column, j) =>
        `<th class="muted" align="${align[j]}" style="${cellStyle(j)} font-size: 12px; line-height: 16px; font-weight: 500; color: ${MUTED};">${escapeHtml(column)}</th>`,
    )
    .join('');
  const body = table.rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell, j) =>
              `<td class="ink rule" align="${align[j]}" valign="top" style="${cellStyle(j)} border-top: 1px solid ${RULE}; font-size: 14px; line-height: 20px; color: ${INK}; ${NUMS} word-break: break-word;">${escapeHtml(cell)}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('\n');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse; margin-top: 8px;">
<tr>${head}</tr>
${body}
</table>`;
}

function blockHtml(title: string, inner: string, note?: string): string {
  const noteHtml = note
    ? `<div class="muted" style="font-size: 13px; line-height: 18px; color: ${MUTED}; margin-top: 2px;">${escapeHtml(note)}</div>`
    : '';
  return `<tr><td class="rule" style="border-top: 1px solid ${RULE}; padding: 22px 0 24px 0;">
<div class="ink" style="font-size: 16px; line-height: 22px; font-weight: 600; color: ${INK};">${escapeHtml(title)}</div>
${noteHtml}
<div style="margin-top: 10px;">${inner}</div>
</td></tr>`;
}

function sectionHtml(section: ReportSection): string {
  if (section.failed !== undefined) {
    const inner = `<div class="ink" style="font-size: 15px; line-height: 21px; color: ${INK};">Not read: ${escapeHtml(section.failed)}</div>`;
    return blockHtml(section.title, inner, section.note);
  }
  const parts = [
    section.rows && section.rows.length > 0 ? rowsHtml(section.rows) : '',
    section.table ? tableHtml(section.table) : '',
  ].filter(Boolean);
  const inner =
    parts.length > 0
      ? parts.join('<div style="height: 14px; line-height: 14px;">&#8203;</div>')
      : `<div class="muted" style="font-size: 15px; color: ${MUTED};">None</div>`;
  return blockHtml(section.title, inner, section.note);
}

function linesHtml(lines: readonly string[], format: (line: string) => string): string {
  return lines
    .map(
      (line) =>
        `<div class="ink" style="font-size: 15px; line-height: 21px; color: ${INK}; padding: 3px 0;">${format(line)}</div>`,
    )
    .join('\n');
}

function alertsHtml(alerts: readonly string[]): string {
  if (alerts.length === 0) return '';
  return `<tr><td style="padding: 0 0 24px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse;">
<tr><td class="tint" bgcolor="${TINT}" style="background-color: ${TINT}; border-radius: 6px; padding: 14px 16px;">
<div class="ink" style="font-size: 15px; line-height: 21px; font-weight: 600; color: ${INK}; padding-bottom: 4px;">Worth a look</div>
${linesHtml(alerts, escapeHtml)}
</td></tr>
</table>
</td></tr>`;
}

export function renderHtml(report: DailyReport): string {
  const actions =
    report.actions.length > 0
      ? linesHtml(report.actions, linkify)
      : `<div class="muted" style="font-size: 15px; line-height: 21px; color: ${MUTED};">None</div>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(subjectOf(report))}</title>
<style>${DARK_CSS}
</style>
</head>
<body class="paper" style="margin: 0; padding: 0; background-color: ${PAPER}; -webkit-text-size-adjust: 100%;">
<table role="presentation" class="paper" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="background-color: ${PAPER}; border-collapse: collapse;">
<tr><td align="center" style="padding: 28px 20px 40px 20px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 600px; border-collapse: collapse; font-family: ${FONT};">
<tr><td style="padding: 0 0 24px 0;">
<div class="muted" style="font-size: 13px; line-height: 18px; color: ${MUTED};">${escapeHtml(SITE_NAME)}</div>
<div class="ink" style="font-size: 20px; line-height: 26px; font-weight: 600; color: ${INK}; margin-top: 2px;">${escapeHtml(longDate(report.date))}</div>
</td></tr>
<tr><td style="padding: 0 0 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse;">
<tr>
${figureHtml(report.visitors, 'Visitors')}
${figureHtml(report.pageviews, 'Pageviews')}
${figureHtml(report.googleReferrals, 'From Google')}
</tr>
</table>
</td></tr>
${alertsHtml(report.alerts)}
${report.sections.map(sectionHtml).join('\n')}
${blockHtml('Action taken', actions)}
</table>
</td></tr>
</table>
</body>
</html>
`;
}

// Plain text

function rowsText(rows: readonly ReportRow[]): string[] {
  const labelWidth = Math.max(...rows.map((row) => row.label.length));
  const valueWidth = Math.max(...rows.map((row) => row.value.length));
  return rows.map((row) => {
    const line = `${row.label.padEnd(labelWidth)}  ${row.value.padStart(valueWidth)}`;
    return row.compare ? `${line}  (${row.compare})` : line;
  });
}

function tableText(table: ReportTable): string[] {
  const align = alignmentsOf(table);
  const lines = [table.columns, ...table.rows];
  const widths = table.columns.map((_, j) =>
    Math.max(...lines.map((row) => (row[j] ?? '').length)),
  );
  return lines.map((row) =>
    row
      .map((cell, j) => {
        const last = j === row.length - 1;
        if (align[j] === 'right') return cell.padStart(widths[j] ?? 0);
        return last ? cell : cell.padEnd(widths[j] ?? 0);
      })
      .join('  ')
      .trimEnd(),
  );
}

function sectionText(section: ReportSection): string[] {
  const lines = [section.title];
  if (section.note) lines.push(section.note);
  if (section.failed !== undefined) return [...lines, `Not read: ${section.failed}`];
  const rows = section.rows && section.rows.length > 0 ? rowsText(section.rows) : [];
  const table = section.table ? tableText(section.table) : [];
  if (rows.length === 0 && table.length === 0) return [...lines, 'None'];
  return [...lines, ...rows, ...(rows.length > 0 && table.length > 0 ? [''] : []), ...table];
}

export function renderText(report: DailyReport): string {
  const blocks: string[][] = [
    [`${SITE_NAME}, ${longDate(report.date)}`],
    [
      `Visitors     ${formatCount(report.visitors)}`,
      `Pageviews    ${formatCount(report.pageviews)}`,
      `From Google  ${formatCount(report.googleReferrals)}`,
    ],
  ];
  if (report.alerts.length > 0) blocks.push(['Worth a look', ...report.alerts]);
  blocks.push(...report.sections.map(sectionText));
  blocks.push(['Action taken', ...(report.actions.length > 0 ? report.actions : ['None'])]);
  return `${blocks.map((block) => block.join('\n')).join('\n\n')}\n`;
}

/** The subject, HTML and plain text of one report. */
export function renderEmail(report: DailyReport): RenderedEmail {
  return { subject: subjectOf(report), html: renderHtml(report), text: renderText(report) };
}
