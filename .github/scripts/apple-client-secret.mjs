// Signs the client secret Auth gives Apple for Sign in with Apple on the web (ADR 0218): a JWT
// for the Services ID, signed with the Sign in with Apple key (ES256). Apple takes one for at most
// six months, so the deploy signs a new one each time it pushes the settings. Reads
// APPLE_PRIVATE_KEY (the .p8 file's text), APPLE_KEY_ID, APPLE_TEAM_ID and APPLE_SERVICES_ID, and
// writes the JWT to standard output, with no newline. delete-account signs the same kind of JWT in
// Deno (supabase/functions/_shared/apple.ts): a change to Apple's claims goes into both.
import { createPrivateKey, sign } from 'node:crypto';

/** Apple's limit is 15,777,000 seconds; 180 days stays under it. */
const LIFETIME_SECONDS = 180 * 24 * 60 * 60;

const { APPLE_PRIVATE_KEY, APPLE_KEY_ID, APPLE_TEAM_ID, APPLE_SERVICES_ID } = process.env;
for (const [name, value] of Object.entries({
  APPLE_PRIVATE_KEY,
  APPLE_KEY_ID,
  APPLE_TEAM_ID,
  APPLE_SERVICES_ID,
})) {
  if (!value) {
    console.error(`${name} is missing`);
    process.exit(1);
  }
}

/** The key as PEM, whether the secret kept the .p8 file's lines or was put on one line. */
function pem(text) {
  const body = text.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g) ?? [];
  return ['-----BEGIN PRIVATE KEY-----', ...lines, '-----END PRIVATE KEY-----', ''].join('\n');
}

const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const unsigned = [
  part({ alg: 'ES256', kid: APPLE_KEY_ID, typ: 'JWT' }),
  part({
    iss: APPLE_TEAM_ID,
    iat: now,
    exp: now + LIFETIME_SECONDS,
    aud: 'https://appleid.apple.com',
    sub: APPLE_SERVICES_ID,
  }),
].join('.');
// JWTs carry ES256 as the raw r and s, not the DER that Node signs by default.
const signature = sign('sha256', Buffer.from(unsigned), {
  key: createPrivateKey(pem(APPLE_PRIVATE_KEY)),
  dsaEncoding: 'ieee-p1363',
});
process.stdout.write(`${unsigned}.${signature.toString('base64url')}`);
