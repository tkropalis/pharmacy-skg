import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST, feedbackEmail, resetRateLimit } from './feedback.ts';

const valid = { answer: 'down', comment: 'Το φαρμακείο είχε μετακομίσει.', page: '/farmakeio/x/' };
const KEY = 're_test_key_123456';

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://example.test/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const resendOk = () => new Response(JSON.stringify({ id: 'email-1' }), { status: 200 });

describe('POST /api/feedback', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    resetRateLimit();
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => Promise.resolve(resendOk()));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('RESEND_API_KEY', KEY);
    vi.stubEnv('REPORT_EMAIL_TO', 'owner@example.test');
    vi.stubEnv('REPORT_EMAIL_FROM', 'app@example.test');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function sentEmail(): { url: string; init: RequestInit; payload: Record<string, unknown> } {
    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error('fetch was not called');
    const init = call[1] ?? {};
    return {
      url: String(call[0]),
      init,
      payload: JSON.parse(String(init.body)) as Record<string, unknown>,
    };
  }

  it('sends one plain-text email through Resend', async () => {
    const response = await POST(post(valid));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const { url, init, payload } = sentEmail();
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(`Bearer ${KEY}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(Object.keys(payload).sort()).toEqual(['from', 'subject', 'text', 'to']);
    expect(payload['from']).toBe('app@example.test');
    expect(payload['to']).toEqual(['owner@example.test']);
    expect(payload['subject']).toBe('Farmakeiotwra - Feedback (Thumbs down)');
    const text = String(payload['text']);
    expect(text).toMatch(/^Answer: Thumbs down\nPage: \/farmakeio\/x\/\nTime: /);
    expect(text.endsWith(`\n\n${valid.comment}`)).toBe(true);
  });

  it('says thumbs up in the subject for an up answer', async () => {
    await POST(post({ ...valid, answer: 'up' }));
    expect(sentEmail().payload['subject']).toBe('Farmakeiotwra - Feedback (Thumbs up)');
  });

  it('writes the Athens date and time', () => {
    const { text } = feedbackEmail('up', '/', 'ok', new Date('2026-12-07T21:05:00Z'));
    expect(text).toContain('Time: 07/12/2026, 23:05 (Athens)');
  });

  it('answers 503 without the environment, and sends nothing', async () => {
    for (const name of ['RESEND_API_KEY', 'REPORT_EMAIL_TO', 'REPORT_EMAIL_FROM']) {
      resetRateLimit();
      vi.stubEnv(name, '');
      expect((await POST(post(valid))).status, name).toBe(503);
      vi.stubEnv(name, 'x');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a bad answer, an empty or too long comment, and a page that is not a path', async () => {
    for (const bad of [
      { ...valid, answer: 'meh' },
      { ...valid, answer: undefined },
      { ...valid, comment: undefined },
      { ...valid, comment: '' },
      { ...valid, comment: '  \n\t ' },
      { ...valid, comment: '\u200b\u0000' },
      { ...valid, comment: 'x'.repeat(1001) },
      { ...valid, page: 'https://evil.example/' },
      { ...valid, page: 'farmakeio/' },
      { ...valid, page: '/a?query=1' },
      { ...valid, page: `/${'a'.repeat(200)}` },
      { ...valid, page: undefined },
    ]) {
      resetRateLimit(); // this test sends more than the limit allows
      expect((await POST(post(bad))).status, JSON.stringify(bad)).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts exactly 1000 characters, trimmed', async () => {
    const response = await POST(post({ ...valid, comment: `  ${'x'.repeat(1000)}  ` }));
    expect(response.status).toBe(201);
  });

  it('rejects invalid JSON, a wrong content type and an oversized body', async () => {
    expect((await POST(post('{not json'))).status).toBe(400);
    expect((await POST(post(valid, { 'Content-Type': 'text/plain' }))).status).toBe(415);
    expect((await POST(post(valid, { 'Content-Type': 'application/json5' }))).status).toBe(415);
    const huge = JSON.stringify({ ...valid, comment: 'x'.repeat(9000) });
    expect((await POST(post(huge))).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses cross-site requests', async () => {
    expect((await POST(post(valid, { 'Sec-Fetch-Site': 'cross-site' }))).status).toBe(403);
    expect((await POST(post(valid, { 'Sec-Fetch-Site': 'same-origin' }))).status).toBe(201);
  });

  it('removes control and invisible characters from the comment', async () => {
    await POST(post({ ...valid, comment: 'γραμμή\u202e 1\u0000\r\nγραμμή 2\n\n\n\nτέλος' }));
    const text = String(sentEmail().payload['text']);
    expect(text).toContain('γραμμή 1\nγραμμή 2\n\nτέλος');
    expect(text).not.toContain('\u202e');
  });

  it('limits a client to 5 comments in 10 minutes, per first forwarded address', async () => {
    const from = (ip: string) => post(valid, { 'X-Forwarded-For': `${ip}, 10.0.0.1` });
    for (let i = 0; i < 5; i++) expect((await POST(from('203.0.113.7'))).status).toBe(201);
    const limited = await POST(from('203.0.113.7'));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ ok: false, error: 'rate-limited' });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect((await POST(from('203.0.113.8'))).status).toBe(201);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1000);
    expect((await POST(from('203.0.113.7'))).status).toBe(201);
    vi.useRealTimers();
  });

  it('answers 502 when Resend fails, never logging or returning the comment or the key', async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(new Response(JSON.stringify({ message: `bad key ${KEY}` }), { status: 401 })),
    );
    const failed = await POST(post(valid));
    expect(failed.status).toBe(502);
    const failedBody = await failed.text();
    fetchMock.mockImplementationOnce(() => Promise.reject(new Error(`offline ${KEY}`)));
    const unreachable = await POST(post(valid));
    expect(unreachable.status).toBe(502);
    const unreachableBody = await unreachable.text();

    const logged = JSON.stringify([
      ...vi.mocked(console.error).mock.calls,
      ...vi.mocked(console.log).mock.calls,
    ]);
    for (const text of [logged, failedBody, unreachableBody]) {
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(valid.comment);
      expect(text).not.toContain('owner@example.test');
    }
  });
});
