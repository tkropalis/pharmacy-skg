import { createSign } from 'node:crypto';

/** The Search Console scope; read and write, because a sitemap resubmit needs write. */
export const SCOPE = 'https://www.googleapis.com/auth/webmasters';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const TOKEN_TIMEOUT_MS = 15_000;

export interface Credentials {
  readonly clientEmail: string;
  readonly privateKey: string;
  readonly tokenUri: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads the service account key JSON from GSC_CREDENTIALS, raw or base64 encoded. */
export function parseCredentials(input: string): Credentials {
  const text = input.trim();
  const json = text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('GSC_CREDENTIALS is neither JSON nor base64 encoded JSON');
  }
  if (!isRecord(parsed)) throw new Error('GSC_CREDENTIALS is not a JSON object');
  const { client_email: email, private_key: key, token_uri: uri } = parsed;
  if (typeof email !== 'string' || typeof key !== 'string') {
    throw new Error('GSC_CREDENTIALS lacks client_email or private_key');
  }
  return {
    clientEmail: email,
    privateKey: key,
    tokenUri: typeof uri === 'string' && uri !== '' ? uri : DEFAULT_TOKEN_URI,
  };
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

/** A signed RS256 JWT assertion for the service account, valid for one hour. */
export function buildJwt(credentials: Credentials, nowSeconds: number): string {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: credentials.clientEmail,
      scope: SCOPE,
      aud: credentials.tokenUri,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const unsigned = `${header}.${claims}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(credentials.privateKey);
  return `${unsigned}.${base64url(signature)}`;
}

/** Exchanges the signed assertion for an access token. Never includes the token in errors. */
export async function fetchAccessToken(
  credentials: Credentials,
  fetchImpl: typeof fetch = fetch,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: buildJwt(credentials, nowSeconds),
  });
  const response = await fetchImpl(credentials.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`token endpoint answered ${response.status}`);
  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.access_token !== 'string') {
    throw new Error('token endpoint answered without an access token');
  }
  return data.access_token;
}
