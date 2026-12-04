import { describe, expect, it } from 'vitest';
import { DISALLOWED_CRAWLERS, renderRobots } from './robots.ts';

/** The groups of a robots.txt: each User-agent line with the rules that follow it. */
function groups(text: string): Map<string, string[]> {
  const result = new Map<string, string[]>();
  let agents: string[] = [];
  let inRules = false;
  for (const line of text.split('\n')) {
    const [field, ...rest] = line.split(':');
    const value = rest.join(':').trim();
    if (field === 'User-agent') {
      if (inRules) agents = [];
      inRules = false;
      agents.push(value);
      result.set(value, []);
    } else if (field === 'Allow' || field === 'Disallow') {
      inRules = true;
      for (const agent of agents) result.get(agent)?.push(`${field}: ${value}`);
    }
  }
  return result;
}

describe('renderRobots', () => {
  const text = renderRobots('https://example.test');
  const rules = groups(text);

  it('lets every other crawler read the pages, but not the API or the data files', () => {
    expect(rules.get('*')).toEqual(['Allow: /', 'Disallow: /api/', 'Disallow: /data/']);
  });

  it('asks AI training and SEO crawlers to stay away', () => {
    for (const name of DISALLOWED_CRAWLERS) expect(rules.get(name)).toEqual(['Disallow: /']);
  });

  it('never names a search engine or an AI assistant that answers people', () => {
    const answering = [
      'Googlebot',
      'Google-Extended',
      'Bingbot',
      'Applebot',
      'Applebot-Extended',
      'DuckDuckBot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'PerplexityBot',
      'Perplexity-User',
      'Claude-SearchBot',
      'Claude-User',
      'Amazonbot',
    ];
    const named = [...rules.keys()].map((name) => name.toLowerCase());
    for (const name of answering) expect(named).not.toContain(name.toLowerCase());
  });

  it('points to the sitemap with the full site address', () => {
    expect(text.endsWith('\nSitemap: https://example.test/sitemap.xml\n')).toBe(true);
  });
});
