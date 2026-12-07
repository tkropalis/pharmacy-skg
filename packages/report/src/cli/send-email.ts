/**
 * Sends the daily report email through Resend (docs/daily-report.md, decision D32).
 *
 * Usage: node send-email.ts --subject <text>   (the plain-text body is read from stdin)
 *
 * Environment: RESEND_API_KEY, REPORT_EMAIL_TO, REPORT_EMAIL_FROM. Never prints the key.
 */
import { readEmailConfig, sendEmail } from '../email.ts';

function subjectFlag(args: readonly string[]): string {
  const at = args.indexOf('--subject');
  const value = at === -1 ? undefined : args[at + 1];
  if (value === undefined) throw new Error('--subject needs a text');
  return value;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks).toString('utf8');
}

async function main(): Promise<void> {
  const config = readEmailConfig(process.env);
  const subject = subjectFlag(process.argv.slice(2));
  const id = await sendEmail(config, subject, await readStdin());
  process.stdout.write(`${id}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`send-email: ${message}\n`);
  process.exit(1);
});
