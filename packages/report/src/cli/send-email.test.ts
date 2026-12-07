import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { runSendEmail } from './send-email.ts';

const fixture = readFileSync(new URL('../fixtures/daily-report.json', import.meta.url), 'utf8');
const env = {
  RESEND_API_KEY: 're_secret',
  REPORT_EMAIL_TO: 'to@example.test',
  REPORT_EMAIL_FROM: 'Site <from@example.test>',
};

function stdin(text: string): Readable {
  return Readable.from([Buffer.from(text, 'utf8')]);
}

describe('send-email', () => {
  it('reads the report from stdin and sends the rendered email', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchMock = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string) as Record<string, unknown>);
      return Response.json({ id: 'id-1' });
    }) as unknown as typeof fetch;
    expect(await runSendEmail(stdin(fixture), env, fetchMock)).toBe('id-1');
    expect(bodies[0]?.subject).toBe('Farmakeiotwra - Daily Usage Report (06/12/26)');
    expect(bodies[0]?.html).toContain('Reached a pharmacy');
    expect(bodies[0]?.text).toContain('Google search, 28 days');
  });

  it('refuses text that is not JSON, and a bad report, before calling the network', async () => {
    const fetchMock = (async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;
    await expect(runSendEmail(stdin('Visitors: 35'), env, fetchMock)).rejects.toThrow(
      'stdin is not one JSON document',
    );
    const bad = JSON.stringify({ ...JSON.parse(fixture), pageviews: null });
    await expect(runSendEmail(stdin(bad), env, fetchMock)).rejects.toThrow(
      'pageviews must be a number',
    );
  });
});
