/**
 * Writes the daily report email rendered from the fixture, to open in a browser.
 *
 * Usage: node preview.ts <output.html> [report.json]   (defaults to fixtures/daily-report.json)
 *
 * Sends nothing and calls no service.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseDailyReport, renderEmail } from '../render.ts';

async function main(): Promise<void> {
  const [output, input] = process.argv.slice(2);
  if (!output) throw new Error('give the path to write the HTML to');
  const source = input ?? new URL('../fixtures/daily-report.json', import.meta.url);
  const email = renderEmail(parseDailyReport(JSON.parse(await readFile(source, 'utf8'))));
  await writeFile(output, email.html, 'utf8');
  process.stdout.write(`${email.subject}\n${output}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`preview: ${message}\n`);
  process.exit(1);
});
