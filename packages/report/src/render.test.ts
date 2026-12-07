import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  feedbackIgnored,
  parseDailyReport,
  renderEmail,
  renderHtml,
  renderText,
  subjectOf,
  toneAgainst,
  type DailyReport,
} from './render.ts';

const fixture: unknown = JSON.parse(
  readFileSync(new URL('./fixtures/daily-report.json', import.meta.url), 'utf8'),
);

const base: DailyReport = {
  date: '2026-12-06',
  visitors: 35,
  visitorsAvg7: 2.6,
  pageviews: 61,
  directions: 6,
  calls: 4,
  openApp: 1,
  googleReferrals: 1,
  googleReferralsAvg7: 0.1,
  inspections: [
    { path: '/', indexed: true },
    { path: '/efimeries/attiki/', indexed: false },
  ],
  todo: [],
  topPages: [{ label: 'Home', visitors: 11 }],
  topQueries: [{ query: 'φαρμακεια ανοιχτα τωρα', impressions: 388 }],
  feedbackShown: 9,
  feedbackUp: 2,
  feedbackDown: 0,
  feedbackClosed: 4,
  actions: [],
  failed: [],
};

const AMBER = '#e7b75a';
const GREEN = '#43c584';

describe('parseDailyReport', () => {
  it('accepts the fixture', () => {
    const report = parseDailyReport(fixture);
    expect(report.date).toBe('2026-12-06');
    expect(report.inspections).toHaveLength(5);
    expect(report.feedbackUp).toBe(3);
    expect(report.feedbackDown).toBe(1);
  });

  it('accepts null averages', () => {
    const report = parseDailyReport({ ...base, visitorsAvg7: null, googleReferralsAvg7: null });
    expect(report.visitorsAvg7).toBeNull();
  });

  it('names the first bad field', () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ date: '6 Dec' }, 'date must be a date as YYYY-MM-DD'],
      [{ date: '2026-13-45' }, 'date must be a date'],
      [{ visitors: '35' }, 'visitors must be a number of 0 or more'],
      [{ visitorsAvg7: undefined }, 'visitorsAvg7 must be a number of 0 or more, or null'],
      [{ calls: -1 }, 'calls must be a number'],
      [{ inspections: [{ path: '/', indexed: 'yes' }] }, 'inspections[0].indexed must be true'],
      [{ inspections: Array(6).fill({ path: '/', indexed: true }) }, 'inspections must have at'],
      [{ todo: ['x'.repeat(121)] }, 'todo[0] must be at most 120 characters'],
      [{ topPages: Array(4).fill({ label: 'Home', visitors: 1 }) }, 'topPages must have at most 3'],
      [{ topQueries: [{ query: 'q' }] }, 'topQueries[0].impressions must be a number'],
      [{ feedbackUp: undefined }, 'feedbackUp must be a number of 0 or more'],
      [{ feedbackDown: -1 }, 'feedbackDown must be a number of 0 or more'],
      [{ feedbackShown: undefined }, 'feedbackShown must be a number of 0 or more'],
      [{ feedbackClosed: -2 }, 'feedbackClosed must be a number of 0 or more'],
      [{ actions: 'none' }, 'actions must be an array'],
      [{ failed: [3] }, 'failed[0] must be a string'],
    ];
    expect(() => parseDailyReport(null)).toThrow('report must be an object');
    for (const [change, message] of cases) {
      expect(() => parseDailyReport({ ...base, ...change })).toThrow(message);
    }
  });
});

describe('subjectOf', () => {
  it('is fixed, with the date as DD/MM/YY', () => {
    expect(subjectOf(base)).toBe('Farmakeiotwra - Daily Usage Report (06/12/26)');
    expect(subjectOf({ ...base, date: '2027-01-01' })).toBe(
      'Farmakeiotwra - Daily Usage Report (01/01/27)',
    );
  });

  it('never changes with to-dos or failures', () => {
    const subject = subjectOf({ ...base, todo: ['Fix it'], failed: ['Vercel: timeout'] });
    expect(subject).toBe('Farmakeiotwra - Daily Usage Report (06/12/26)');
  });
});

describe('toneAgainst', () => {
  it('is good at or above the average, check under half, muted between', () => {
    expect(toneAgainst(3, 3)).toBe('good');
    expect(toneAgainst(1, 3)).toBe('check');
    expect(toneAgainst(2, 3)).toBe('muted');
  });
});

describe('renderHtml', () => {
  it('is dark first, UTF-8 and at most 480px wide', () => {
    const html = renderHtml(base);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="color-scheme" content="dark">');
    expect(html).toContain('<body bgcolor="#0e1512"');
    expect(html).toContain('max-width: 480px');
  });

  it('shows the four tiles with their lines', () => {
    const html = renderHtml(base);
    for (const text of ['Visitors', 'Reached a pharmacy', 'From Google', 'Google indexed']) {
      expect(html).toContain(`>${text}</div>`);
    }
    expect(html).toContain('>10</div>');
    expect(html).toContain('6 directions, 4 calls');
    expect(html).toContain('avg 2.6');
    expect(html).toMatch(new RegExp(`color: ${AMBER};[^>]*>1/2</div>`));
    const all = renderHtml({ ...base, inspections: [{ path: '/', indexed: true }] });
    expect(all).toMatch(new RegExp(`color: ${GREEN};[^>]*>1/1</div>`));
  });

  it('leaves out the average line when it is null', () => {
    const html = renderHtml({ ...base, visitorsAvg7: null, googleReferralsAvg7: null });
    expect(html).not.toContain('avg ');
  });

  it('shows the to-do and failed boxes only when they have lines', () => {
    const empty = renderHtml(base);
    expect(empty).not.toContain('#2a2414');
    const html = renderHtml({
      ...base,
      todo: ['Request indexing in Search Console: /efimeries/attiki/'],
      failed: ['Search Console: oauth2 answered 400'],
    });
    expect(html).toContain('bgcolor="#2a2414"');
    expect(html).toContain('Request indexing in Search Console: <span>/efimeries/attiki/</span>');
    expect(html).toContain('Search Console: oauth2 answered 400');
  });

  it('escapes every string', () => {
    const html = renderHtml({
      ...base,
      todo: ['<script>alert("x")</script> & more'],
      topQueries: [{ query: 'φαρμακεια <b>', impressions: 2 }],
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more');
    expect(html).toContain('φαρμακεια &lt;b&gt;');
    expect(escapeHtml('a&b<c>"d"')).toBe('a&amp;b&lt;c&gt;&quot;d&quot;');
  });

  it('gives clients no bare domain to autolink and no anchor but a pull request', () => {
    const html = renderHtml({
      ...base,
      actions: ['Resubmitted https://farmakeiotwra.gr/sitemap-index.xml'],
    });
    expect(html).not.toContain('farmakeiotwra.gr');
    expect(html).not.toContain('https://');
    expect(html).not.toContain('<a ');
    const pr = renderHtml({ ...base, actions: ['Opened https://github.com/o/r/pull/9'] });
    expect(pr).toContain('<a href="https://github.com/o/r/pull/9"');
    expect(pr).toContain('>PR #9</a>');
  });

  it('keeps numbers on one line and lets names wrap', () => {
    const html = renderHtml(base);
    expect(html).toContain('word-break: break-word;">φαρμακεια ανοιχτα τωρα</td>');
    expect(html).toMatch(/width: 48px;[^>]*white-space: nowrap; text-align: right;">388</);
  });

  it('lists the feedback thumbs after Google search, in the same row style, zeros included', () => {
    const html = renderHtml(base);
    const google = html.indexOf('>Google search, 28 days</div>');
    const feedback = html.indexOf('>Feedback</div>');
    expect(google).toBeGreaterThan(-1);
    expect(feedback).toBeGreaterThan(google);
    expect(html.indexOf('No action taken')).toBeGreaterThan(feedback);
    expect(html).toContain('word-break: break-word;">Helpful</td>');
    expect(html).toContain('word-break: break-word;">Not helpful</td>');
    for (const label of ['Shown', 'Closed', 'Ignored']) {
      expect(html).toContain(`word-break: break-word;">${label}</td>`);
    }
    expect(html).toMatch(/width: 48px;[^>]*white-space: nowrap; text-align: right;">2</);
    expect(html).toMatch(/width: 48px;[^>]*white-space: nowrap; text-align: right;">0</);
  });

  it('counts as ignored what was shown but neither answered nor closed, never below 0', () => {
    expect(feedbackIgnored(base)).toBe(3);
    expect(feedbackIgnored({ ...base, feedbackShown: 1 })).toBe(0);
  });

  it('says No action taken when there was none', () => {
    expect(renderHtml(base)).toContain('No action taken');
  });
});

describe('renderText', () => {
  it('follows the same order', () => {
    const text = renderText({
      ...base,
      todo: ['Request indexing: /efimeries/attiki/'],
      failed: ['Vercel: timeout'],
      topPages: [
        { label: 'Dated duty pages', visitors: 14 },
        { label: 'Home', visitors: 9 },
      ],
    });
    expect(text).toBe(
      [
        'farmakeiotwra  06/12/26',
        '',
        'Visitors 35 (avg 2.6)',
        'Reached a pharmacy 10 (6 directions, 4 calls)',
        'From Google 1 (avg 0.1)',
        'Google indexed 1/2 (key pages)',
        '',
        'Request indexing: /efimeries/attiki/',
        '',
        'Vercel: timeout',
        '',
        'Top pages',
        'Dated duty pages  14',
        'Home               9',
        '',
        'Google search, 28 days',
        'φαρμακεια ανοιχτα τωρα  388',
        '',
        'Feedback',
        'Shown        9',
        'Helpful      2',
        'Not helpful  0',
        'Closed       4',
        'Ignored      3',
        '',
        'No action taken',
        '',
      ].join('\n'),
    );
  });
});

describe('renderEmail', () => {
  it('renders all three parts from the fixture without em dashes', () => {
    const email = renderEmail(parseDailyReport(fixture));
    expect(email.subject).toBe('Farmakeiotwra - Daily Usage Report (06/12/26)');
    const dash = String.fromCharCode(0x2014);
    for (const part of [email.subject, email.html, email.text]) expect(part).not.toContain(dash);
  });
});
