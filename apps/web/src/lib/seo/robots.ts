/**
 * robots.txt. Search engines and the AI assistants that answer people's questions (ChatGPT
 * search, Perplexity, Claude, Gemini through Google, Copilot through Bing) may read every page.
 * Crawlers that only train models or sell SEO data are asked to stay away: they brought about a
 * third of the requests in November 2026 and no visitors (docs/decisions.md, "Crawlers"). The
 * Vercel Firewall enforces the same list for the ones that ignore this file. The data files stay
 * readable: the app pages load them, and a search engine that may not fetch them renders the page
 * as a failed load. vercel.json keeps them out of the index with an X-Robots-Tag header.
 */

/** Crawlers asked not to crawl anything: AI training and SEO tools. */
export const DISALLOWED_CRAWLERS: readonly string[] = [
  // AI training. Their search and answer agents (OAI-SearchBot, ChatGPT-User, Claude-SearchBot,
  // Claude-User, PerplexityBot) are separate names and stay allowed.
  'GPTBot',
  'ClaudeBot',
  'CCBot',
  'Bytespider',
  'meta-externalagent',
  // SEO tools.
  'AhrefsBot',
  'AhrefsSiteAudit',
  'SemrushBot',
  'SERankingBacklinksBot',
  'MJ12bot',
  'DotBot',
  'DataForSeoBot',
  'BLEXBot',
];

export function renderRobots(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    ...DISALLOWED_CRAWLERS.map((name) => `User-agent: ${name}`),
    'Disallow: /',
    '',
    `Sitemap: ${new URL('/sitemap.xml', origin).href}`,
    '',
  ].join('\n');
}
