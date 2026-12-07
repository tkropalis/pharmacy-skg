import { describe, expect, it } from 'vitest';
import { readEmailConfig, sendEmail } from './email.ts';

const config = { apiKey: 're_secret', to: 'to@example.test', from: 'Site <from@example.test>' };

describe('readEmailConfig', () => {
  const env = {
    RESEND_API_KEY: 're_secret',
    REPORT_EMAIL_TO: 'to@example.test',
    REPORT_EMAIL_FROM: 'Site <from@example.test>',
  };

  it('reads the three variables', () => {
    expect(readEmailConfig(env)).toEqual(config);
  });

  it('names the first missing variable', () => {
    expect(() => readEmailConfig({})).toThrow('RESEND_API_KEY is not set');
    expect(() => readEmailConfig({ ...env, REPORT_EMAIL_TO: undefined })).toThrow(
      'REPORT_EMAIL_TO is not set',
    );
    expect(() => readEmailConfig({ ...env, REPORT_EMAIL_FROM: '' })).toThrow(
      'REPORT_EMAIL_FROM is not set',
    );
  });
});

describe('sendEmail', () => {
  it('posts the subject, html and text and returns the id', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const fetchMock = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Response.json({ id: 'abc123' });
    }) as unknown as typeof fetch;
    expect(await sendEmail(config, 'Subject', 'Body', '<p>Body</p>', fetchMock)).toBe('abc123');
    expect(seen[0]?.url).toBe('https://api.resend.com/emails');
    expect(seen[0]?.init.method).toBe('POST');
    expect(seen[0]?.init.headers).toMatchObject({
      Authorization: 'Bearer re_secret',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(seen[0]?.init.body as string)).toEqual({
      from: config.from,
      to: [config.to],
      subject: 'Subject',
      html: '<p>Body</p>',
      text: 'Body',
    });
  });

  it('refuses an empty subject or body without calling the network', async () => {
    const fetchMock = (async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;
    await expect(sendEmail(config, ' ', 'Body', '<p>B</p>', fetchMock)).rejects.toThrow(
      'subject is empty',
    );
    await expect(sendEmail(config, 'Subject', '\n', '<p>B</p>', fetchMock)).rejects.toThrow(
      'body is empty',
    );
    await expect(sendEmail(config, 'Subject', 'Body', ' ', fetchMock)).rejects.toThrow(
      'HTML body is empty',
    );
  });

  it('reports the status and message on failure, never the key', async () => {
    const fetchMock = (async () =>
      Response.json({ message: 'The domain is not verified' }, { status: 403 })) as typeof fetch;
    const error = (await sendEmail(config, 'S', 'B', '<p>B</p>', fetchMock).catch(
      (e: Error) => e,
    )) as Error;
    expect(error.message).toBe('resend answered 403: The domain is not verified');
    expect(error.message).not.toContain('re_secret');
  });

  it('copes with a non-JSON error body', async () => {
    const fetchMock = (async () => new Response('bad gateway', { status: 502 })) as typeof fetch;
    await expect(sendEmail(config, 'S', 'B', '<p>B</p>', fetchMock)).rejects.toThrow(
      'resend answered 502',
    );
  });
});
