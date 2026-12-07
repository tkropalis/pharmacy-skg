import { createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildJwt, fetchAccessToken, parseCredentials } from './auth.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const key = {
  type: 'service_account',
  client_email: 'report@example.iam.gserviceaccount.com',
  private_key: privateKey,
};

describe('parseCredentials', () => {
  it('reads raw JSON', () => {
    const parsed = parseCredentials(JSON.stringify(key));
    expect(parsed.clientEmail).toBe(key.client_email);
    expect(parsed.tokenUri).toBe('https://oauth2.googleapis.com/token');
  });

  it('reads base64 encoded JSON', () => {
    const encoded = Buffer.from(JSON.stringify(key)).toString('base64');
    expect(parseCredentials(encoded).privateKey).toBe(privateKey);
  });

  it('rejects input that is not credentials without echoing it', () => {
    expect(() => parseCredentials('not-a-secret-value')).toThrow(/GSC_CREDENTIALS/);
    expect(() => parseCredentials('not-a-secret-value')).not.toThrow(/not-a-secret-value/);
    expect(() => parseCredentials('{"client_email":"a"}')).toThrow(/private_key/);
  });
});

describe('buildJwt', () => {
  it('is RS256 signed and verifies with the public key', () => {
    const jwt = buildJwt(parseCredentials(JSON.stringify(key)), 1_000_000);
    const [header, claims, signature] = jwt.split('.') as [string, string, string];
    const verifier = createVerify('RSA-SHA256').update(`${header}.${claims}`);
    expect(verifier.verify(createPublicKey(publicKey), Buffer.from(signature, 'base64url'))).toBe(
      true,
    );
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });
    const payload = JSON.parse(Buffer.from(claims, 'base64url').toString());
    expect(payload).toMatchObject({
      iss: key.client_email,
      scope: 'https://www.googleapis.com/auth/webmasters',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_000_000,
      exp: 1_003_600,
    });
  });
});

describe('fetchAccessToken', () => {
  const credentials = parseCredentials(JSON.stringify(key));

  it('returns the access token', async () => {
    const fetchMock = (async () =>
      Response.json({ access_token: 'tok', expires_in: 3600 })) as typeof fetch;
    expect(await fetchAccessToken(credentials, fetchMock)).toBe('tok');
  });

  it('names the status and nothing else on failure', async () => {
    const fetchMock = (async () =>
      new Response('{"error":"invalid_grant"}', { status: 400 })) as typeof fetch;
    await expect(fetchAccessToken(credentials, fetchMock)).rejects.toThrow(
      'token endpoint answered 400',
    );
  });
});
