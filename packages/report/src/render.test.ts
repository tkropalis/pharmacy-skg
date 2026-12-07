import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  parseDailyReport,
  renderEmail,
  renderHtml,
  renderText,
  subjectOf,
  type DailyReport,
} from './render.ts';

const fixture: unknown = JSON.parse(
  readFileSync(new URL('./fixtures/daily-report.json', import.meta.url), 'utf8'),
);

const base: DailyReport = {
  date: '2026-12-06',
  visitors: 35,
  pageviews: 61,
  googleReferrals: 4,
  alerts: [],
  actions: [],
  sections: [
    {
      title: 'Visitors',
      rows: [{ label: 'Visitors', value: '35', compare: '7-day avg 25.7' }],
    },
  ],
};

describe('parseDailyReport', () => {
  it('accepts the fixture', () => {
    const report = parseDailyReport(fixture);
    expect(report.date).toBe('2026-12-06');
    expect(report.sections.length).toBeGreaterThan(5);
  });

  it('names the first bad field', () => {
    expect(() => parseDailyReport(null)).toThrow('report must be an object');
    expect(() => parseDailyReport({ ...base, date: '6 Dec' })).toThrow(
      'date must be a date as YYYY-MM-DD',
    );
    expect(() => parseDailyReport({ ...base, date: '2026-02-30' })).toThrow('date must be a date');
    expect(() => parseDailyReport({ ...base, date: '2026-13-45' })).toThrow('date must be a date');
    expect(() => parseDailyReport({ ...base, visitors: '35' })).toThrow(
      'visitors must be a number of 0 or more',
    );
    expect(() => parseDailyReport({ ...base, googleReferrals: -1 })).toThrow('googleReferrals');
    expect(() => parseDailyReport({ ...base, alerts: 'none' })).toThrow('alerts must be an array');
    expect(() => parseDailyReport({ ...base, actions: [3] })).toThrow(
      'actions[0] must be a string',
    );
    expect(() =>
      parseDailyReport({ ...base, sections: [{ title: 'A', rows: [{ label: 'x' }] }] }),
    ).toThrow('sections[0].rows[0].value must be a string');
    expect(() =>
      parseDailyReport({
        ...base,
        sections: [{ title: 'A', table: { columns: ['a', 'b'], rows: [['1']] } }],
      }),
    ).toThrow('sections[0].table.rows[0] must have 2 cells');
    expect(() =>
      parseDailyReport({
        ...base,
        sections: [{ title: 'A', table: { columns: ['a'], rows: [], align: ['middle'] } }],
      }),
    ).toThrow('sections[0].table.align[0] must be left or right');
    expect(() => parseDailyReport({ ...base, sections: [{ title: 'Empty' }] })).toThrow(
      'sections[0] needs rows, a table or failed',
    );
  });
});

describe('subjectOf', () => {
  it('reads day, short month and the counts', () => {
    expect(subjectOf(base)).toBe('farmakeiotwra.gr, 6 Dec: 35 visitors, 4 from Google');
    expect(subjectOf({ ...base, date: '2027-01-01', visitors: 1, googleReferrals: 1 })).toBe(
      'farmakeiotwra.gr, 1 Jan: 1 visitor, 1 from Google',
    );
    expect(subjectOf({ ...base, googleReferrals: 0 })).toContain('0 from Google');
  });

  it('never carries a marker, even with alerts', () => {
    const subject = subjectOf({ ...base, alerts: ['Google referrals dropped.'] });
    expect(subject).toBe('farmakeiotwra.gr, 6 Dec: 35 visitors, 4 from Google');
    expect(subject).not.toMatch(/alert/i);
  });
});

describe('renderHtml', () => {
  it('is UTF-8 with light and dark schemes', () => {
    const html = renderHtml(base);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('Sunday 6 December 2026');
  });

  it('escapes every string', () => {
    const html = renderHtml({
      ...base,
      alerts: ['<script>alert("x")</script> & more'],
      sections: [
        {
          title: 'Top "queries"',
          table: { columns: ['Query', 'Clicks'], rows: [['φαρμακεια <b>', '2']] },
        },
      ],
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more');
    expect(html).toContain('Top &quot;queries&quot;');
    expect(html).toContain('φαρμακεια &lt;b&gt;');
    expect(escapeHtml('a&b<c>"d"')).toBe('a&amp;b&lt;c&gt;&quot;d&quot;');
  });

  it('shows the alerts block only when alerts fired', () => {
    expect(renderHtml(base)).not.toContain('Worth a look');
    const html = renderHtml({ ...base, alerts: ['Visitors were under half the average.'] });
    expect(html).toContain('Worth a look');
    expect(html.indexOf('Worth a look')).toBeLessThan(html.lastIndexOf('>Visitors</div>'));
    expect(html).toContain('Visitors were under half the average.');
  });

  it('says None when no action was taken, and links a pull request', () => {
    expect(renderHtml(base)).toMatch(/Action taken[\s\S]*None/);
    const html = renderHtml({ ...base, actions: ['Opened https://github.com/o/r/pull/9'] });
    expect(html).toContain('href="https://github.com/o/r/pull/9"');
  });

  it('shows a failed source instead of its rows', () => {
    const html = renderHtml({
      ...base,
      sections: [
        {
          title: 'Search Console',
          rows: [{ label: 'Clicks', value: '3' }],
          failed: 'oauth2 answered 400: invalid_grant',
        },
      ],
    });
    expect(html).toContain('Not read: oauth2 answered 400: invalid_grant');
    expect(html).not.toContain('>Clicks<');
  });

  it('right-aligns number columns', () => {
    const html = renderHtml({
      ...base,
      sections: [{ title: 'T', table: { columns: ['Page', 'Visitors'], rows: [['/', '21']] } }],
    });
    expect(html).toContain('<th class="muted" align="left"');
    expect(html).toContain('<th class="muted" align="right"');
  });
});

describe('renderText', () => {
  it('lays out sections, aligned rows and table lines', () => {
    const text = renderText({
      ...base,
      alerts: ['Clicks dropped.'],
      sections: [
        {
          title: 'Search Console',
          note: 'Data for 4 Dec',
          rows: [
            { label: 'Clicks', value: '3', compare: '7-day avg 4.1' },
            { label: 'Impressions', value: '212' },
          ],
        },
        { title: 'Top pages', table: { columns: ['Page', 'Clicks'], rows: [['/', '9']] } },
        { title: 'Vercel', failed: 'timeout' },
      ],
    });
    expect(text).toContain('Worth a look\nClicks dropped.\n\nSearch Console');
    expect(text).toContain(
      'Search Console\nData for 4 Dec\nClicks         3  (7-day avg 4.1)\nImpressions  212\n\n',
    );
    expect(text).toContain('Top pages\nPage  Clicks\n/          9\n\n');
    expect(text).toContain('Vercel\nNot read: timeout\n\nAction taken\nNone\n');
    expect(text).not.toContain('<');
  });

  it('leaves the alerts out when none fired', () => {
    expect(renderText(base)).not.toContain('Worth a look');
  });
});

describe('renderEmail', () => {
  it('renders all three parts from the fixture without em dashes', () => {
    const email = renderEmail(parseDailyReport(fixture));
    expect(email.subject).toBe('farmakeiotwra.gr, 6 Dec: 35 visitors, 1 from Google');
    for (const part of [email.subject, email.html, email.text])
      expect(part).not.toContain(String.fromCharCode(0x2014));
  });
});
