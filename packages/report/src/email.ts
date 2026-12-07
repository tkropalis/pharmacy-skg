const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 15_000;

export interface EmailConfig {
  readonly apiKey: string;
  readonly to: string;
  readonly from: string;
}

const REQUIRED = ['RESEND_API_KEY', 'REPORT_EMAIL_TO', 'REPORT_EMAIL_FROM'] as const;

/** Reads the three variables; throws naming the first one that is missing. */
export function readEmailConfig(env: Readonly<Record<string, string | undefined>>): EmailConfig {
  for (const name of REQUIRED) {
    if (!env[name]) throw new Error(`${name} is not set`);
  }
  return {
    apiKey: env.RESEND_API_KEY as string,
    to: env.REPORT_EMAIL_TO as string,
    from: env.REPORT_EMAIL_FROM as string,
  };
}

/** Sends one email (HTML with a plain-text fallback) through Resend and returns its id. Never includes the key in errors. */
export async function sendEmail(
  config: EmailConfig,
  subject: string,
  text: string,
  html: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (subject.trim() === '') throw new Error('the subject is empty');
  if (text.trim() === '') throw new Error('the body is empty');
  if (html.trim() === '') throw new Error('the HTML body is empty');
  const response = await fetchImpl(RESEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.from, to: [config.to], subject, html, text }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data: unknown = await response.json().catch(() => null);
  const record = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  if (!response.ok) {
    const detail = typeof record.message === 'string' ? `: ${record.message}` : '';
    throw new Error(`resend answered ${response.status}${detail}`);
  }
  if (typeof record.id !== 'string') throw new Error('resend answered without an id');
  return record.id;
}
