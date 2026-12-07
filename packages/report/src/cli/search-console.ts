/**
 * Prints the Search Console report as one JSON document (docs/daily-report.md, decision D32).
 *
 * Environment:
 *   GSC_CREDENTIALS  the service account key JSON, raw or base64 encoded
 *   GSC_SITE         the property, default sc-domain:farmakeiotwra.gr
 *
 * Flag --resubmit-sitemap <url> resubmits that sitemap, only if Search Console lists it.
 * Without the flag the run only reads. Never prints the key or the token.
 */
import { fetchAccessToken, parseCredentials } from '../auth.ts';
import { buildReport, DEFAULT_SITE } from '../report.ts';
import { createClient } from '../search-console.ts';

function resubmitFlag(args: readonly string[]): string | null {
  const at = args.indexOf('--resubmit-sitemap');
  if (at === -1) return null;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error('--resubmit-sitemap needs a sitemap URL');
  }
  return value;
}

async function main(): Promise<void> {
  const raw = process.env.GSC_CREDENTIALS;
  if (!raw) throw new Error('GSC_CREDENTIALS is not set');
  const site = process.env.GSC_SITE || DEFAULT_SITE;
  const resubmit = resubmitFlag(process.argv.slice(2));

  const token = await fetchAccessToken(parseCredentials(raw));
  const report = await buildReport(createClient(site, token), { site, resubmit });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`search-console: ${message}\n`);
  process.exit(1);
});
