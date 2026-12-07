/**
 * Sends the daily report email through Resend (docs/daily-report.md, decision D32).
 *
 * Usage: node send-email.ts   (the report is read from stdin as one JSON document, see render.ts)
 *
 * The subject, the HTML and the plain-text fallback are rendered here, never by the task.
 * Environment: RESEND_API_KEY, REPORT_EMAIL_TO, REPORT_EMAIL_FROM. Never prints the key.
 */
import { pathToFileURL } from 'node:url';
import { readEmailConfig, sendEmail } from '../email.ts';
import { parseDailyReport, renderEmail } from '../render.ts';

async function readAll(input: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of input) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks).toString('utf8');
}

/** Reads the report from `input`, checks it, renders it and sends it; returns Resend's id. */
export async function runSendEmail(
  input: AsyncIterable<unknown>,
  env: Readonly<Record<string, string | undefined>>,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const raw = await readAll(input);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    throw new Error(`stdin is not one JSON document${detail}`, { cause: error });
  }
  const email = renderEmail(parseDailyReport(parsed));
  const config = readEmailConfig(env);
  return sendEmail(config, email.subject, email.text, email.html, fetchImpl);
}

async function main(): Promise<void> {
  const id = await runSendEmail(process.stdin, process.env);
  process.stdout.write(`${id}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'unknown error';
    process.stderr.write(`send-email: ${message}\n`);
    process.exit(1);
  });
}
