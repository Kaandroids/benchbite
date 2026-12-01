// Sign in with Apple's REST API, for deleting an account that signs in with Apple (ADR 0187): the
// app's fresh authorization code is traded for Apple's tokens, which proves the owner of the Apple
// Account asks, and the refresh token is then revoked, as App Store guideline 5.1.1(v) asks. The
// requests are signed with a client secret made from the Sign in with Apple key.
import { isObject } from './json.ts';

const APPLE = 'https://appleid.apple.com';

/** The app's bundle ids, the release's and the development build's: Apple's client ids. */
export const APPLE_CLIENT_IDS = ['com.benchbite.app', 'com.benchbite.app.dev'] as const;
export type AppleClientId = (typeof APPLE_CLIENT_IDS)[number];

export const isAppleClientId = (value: unknown): value is AppleClientId =>
  APPLE_CLIENT_IDS.includes(value as AppleClientId);

/** The Sign in with Apple key: its id, the team's, and the key itself as the .p8 file holds it. */
export type AppleKey = { keyId: string; teamId: string; privateKey: string };

/** The key from the functions' secrets, or undefined while they are not set. */
export function appleKey(
  env: (name: string) => string | undefined = Deno.env.get,
): AppleKey | undefined {
  const keyId = env('APPLE_KEY_ID');
  const teamId = env('APPLE_TEAM_ID');
  const privateKey = env('APPLE_PRIVATE_KEY');
  return keyId && teamId && privateKey ? { keyId, teamId, privateKey } : undefined;
}

/** The PKCS #8 bytes of a key in PEM, as Apple's .p8 file holds it. */
function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
}

/** Base64url without padding, as a JWT writes its parts. */
const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

const json64 = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

/**
 * The client secret Apple asks of each request: a JWT signed with ES256 by the key, for the client
 * id, good for five minutes, as it is made for each request.
 */
export async function clientSecret(
  key: AppleKey,
  clientId: AppleClientId,
  now = Date.now(),
): Promise<string> {
  const issuedAt = Math.floor(now / 1000);
  const signing = `${json64({ alg: 'ES256', kid: key.keyId })}.${json64({
    iss: key.teamId,
    iat: issuedAt,
    exp: issuedAt + 300,
    aud: APPLE,
    sub: clientId,
  })}`;
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemBytes(key.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  // WebCrypto signs as r and s side by side, the form a JWT takes.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    cryptoKey,
    new TextEncoder().encode(signing),
  );
  return `${signing}.${base64Url(new Uint8Array(signature))}`;
}

/** What Apple answered: its tokens, Apple's refusal of the code, or that it could not be reached. */
export type AppleTokens =
  | { ok: true; refreshToken: string; subject: string }
  | { ok: false; reason: 'refused' | 'unavailable' };

/** The `sub` of an ID token Apple gave in answer to this request, read without its signature. */
function subjectOf(idToken: unknown): string | undefined {
  if (typeof idToken !== 'string') return undefined;
  try {
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(idToken.split('.')[1] ?? '')));
    return isObject(claims) && typeof claims.sub === 'string' ? claims.sub : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Trades the app's authorization code for Apple's tokens. The ID token comes straight from Apple,
 * over TLS, in answer to the signed request, so its `sub` names the Apple Account that confirmed.
 */
export async function tradeCode(
  key: AppleKey,
  clientId: AppleClientId,
  code: string,
  fetcher: typeof fetch = fetch,
): Promise<AppleTokens> {
  let res: Response;
  try {
    res = await fetcher(`${APPLE}/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: await clientSecret(key, clientId),
        code,
        grant_type: 'authorization_code',
      }),
    });
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  const body: unknown = await res.json().catch(() => null);
  // A code that is wrong, used or older than five minutes.
  if (res.status === 400 && isObject(body) && body.error === 'invalid_grant') {
    return { ok: false, reason: 'refused' };
  }
  const subject = isObject(body) ? subjectOf(body.id_token) : undefined;
  if (!res.ok || !isObject(body) || typeof body.refresh_token !== 'string' || !subject) {
    console.error('Apple did not trade the code', {
      status: res.status,
      error: isObject(body) ? body.error : undefined,
    });
    return { ok: false, reason: 'unavailable' };
  }
  return { ok: true, refreshToken: body.refresh_token, subject };
}

/** Revokes a refresh token, and with it the app's grant to that Apple Account. */
export async function revokeToken(
  key: AppleKey,
  clientId: AppleClientId,
  refreshToken: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetcher(`${APPLE}/auth/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: await clientSecret(key, clientId),
        token: refreshToken,
        token_type_hint: 'refresh_token',
      }),
    });
    if (!res.ok) {
      console.error('Apple did not revoke the token', { status: res.status });
    }
    return res.ok;
  } catch {
    return false;
  }
}
