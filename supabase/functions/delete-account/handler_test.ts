import { assertEquals } from '@std/assert';

import { EXPORTS_BUCKET } from '../_shared/data_export_zip.ts';
import { EXERCISE_PHOTOS_BUCKET } from '../_shared/exercise_photos.ts';
import { PROFILE_PHOTOS_BUCKET } from '../_shared/profile_photos.ts';
import { codeHash } from '../_shared/deletion_code.ts';
import { PAGE_SIZE } from '../_shared/storage.ts';
import { handleDeleteRequest, passwordSignInFromClaims } from './handler.ts';

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';

type Options = {
  storageError?: boolean;
  /** Storage fails only once the user is deleted. */
  storageErrorAfter?: boolean;
  /** A photo another device uploads just as the user is deleted. */
  uploadedLate?: string;
  deleteError?: { status: number } | null;
  /** The answers of the database's functions, by name. */
  rpc?: Record<string, { data: string | boolean | null; error: { message: string } | null }>;
  /** The user is gone already, as after a try whose answer was lost. */
  gone?: boolean;
  /** The user as Auth stores them: a guest, or an account with its address. */
  stored?: 'guest' | 'account';
  email?: string;
  /** The user's export in its bucket (ADR 0169). */
  exports?: Set<string>;
  /** The user's profile photos (ADR 0236). */
  profilePhotos?: Set<string>;
  /** Auth cannot say who the user is. */
  readError?: boolean;
  /** The Apple Account the account signs in with, Apple's `sub` for it (ADR 0187). */
  appleId?: string;
};

/**
 * A stand-in for the service role client: the buckets of user files as sets of paths, refusing
 * other buckets, and auth's deleting of users, which records the ids and the order of the calls.
 */
function fakeAdmin(
  objects: Set<string>,
  {
    storageError,
    storageErrorAfter,
    uploadedLate,
    deleteError = null,
    rpc = {},
    gone,
    stored = 'account',
    email = 'kaan@example.com',
    readError,
    appleId,
    exports = new Set<string>(),
    profilePhotos = new Set<string>(),
  }: Options = {},
) {
  const calls: string[] = [];
  let deleted = false;
  const admin = {
    rpc: (fn: string, args: Record<string, string>) => {
      calls.push(`${fn} ${Object.values(args).join(' ')}`);
      return Promise.resolve(rpc[fn] ?? { data: null, error: { message: `Unexpected ${fn}` } });
    },
    storage: {
      from: (bucket: string) => {
        // The user's export and profile photos, which their deletion removes too (ADR 0169, ADR
        // 0236).
        const buckets: Record<string, Set<string>> = {
          [EXERCISE_PHOTOS_BUCKET]: objects,
          [EXPORTS_BUCKET]: exports,
          [PROFILE_PHOTOS_BUCKET]: profilePhotos,
        };
        const files = buckets[bucket];
        if (!files) {
          throw new Error(`Unexpected bucket ${bucket}`);
        }
        return {
          list: (folder: string, { limit }: { limit: number }) => {
            if (storageError || (storageErrorAfter && deleted)) {
              return Promise.resolve({ data: null, error: new Error('down') });
            }
            const names = [...files]
              .filter((path) => path.startsWith(`${folder}/`))
              .slice(0, limit)
              .map((path) => ({
                id: path,
                name: path.slice(folder.length + 1),
              }));
            return Promise.resolve({ data: names, error: null });
          },
          remove: (paths: string[]) => {
            calls.push('remove');
            paths.forEach((path) => files.delete(path));
            return Promise.resolve({ data: paths, error: null });
          },
        };
      },
    },
    auth: {
      admin: {
        getUserById: () =>
          Promise.resolve(
            gone
              ? { data: null, error: { status: 404 } }
              : readError
                ? { data: null, error: { status: 500 } }
                : {
                    data: {
                      user: {
                        is_anonymous: stored === 'guest',
                        email: stored === 'account' ? email : undefined,
                        identities: appleId ? [{ provider: 'apple', id: appleId }] : [],
                      },
                    },
                    error: null,
                  },
          ),
        deleteUser: (id: string) => {
          calls.push(`delete ${id}`);
          deleted = true;
          if (uploadedLate) objects.add(uploadedLate);
          return Promise.resolve({ data: {}, error: deleteError });
        },
      },
    },
  };
  return { admin: admin as never, calls };
}

const post = (body?: unknown) =>
  new Request('http://localhost/delete-account', {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Now, in seconds since 1970, as the token's times are. */
const now = () => Math.floor(Date.now() / 1000);

/**
 * A request whose session did not sign in with a password: a guest's, which needs no proof, or an
 * account's that brings none. Whether the user is a guest is the fake admin's stored user, as the
 * handler reads it.
 */
const noPassword = (admin: never, userId = A) => ({
  admin,
  userId,
  passwordSignInAt: undefined,
});

/** An account's request, whose session signed in with its password a second ago, or `at`. */
const account = (admin: never, at = now() - 1) => ({
  admin,
  userId: A,
  passwordSignInAt: at,
});

Deno.test('removes only the user’s photos, a page at a time, and then the user', async () => {
  const objects = new Set([
    ...Array.from({ length: PAGE_SIZE + 10 }, (_, index) => `${A}/${index}.jpg`),
    `${B}/kept.jpg`,
  ]);
  const { admin, calls } = fakeAdmin(objects, { stored: 'guest' });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals([...objects], [`${B}/kept.jpg`]);
  assertEquals(calls, ['remove', 'remove', `delete ${A}`]);
});

Deno.test('removes the user’s export with them, and no other user’s', async () => {
  const exports = new Set([`${A}/1.zip`, `${B}/2.zip`]);
  const { admin, calls } = fakeAdmin(new Set(), { stored: 'guest', exports });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 200);
  assertEquals([...exports], [`${B}/2.zip`]);
  assertEquals(calls, ['remove', `delete ${A}`]);
});

Deno.test('removes the user’s profile photos with them, and no other user’s', async () => {
  const profilePhotos = new Set([`${A}/1.jpg`, `${B}/2.jpg`]);
  const { admin, calls } = fakeAdmin(new Set(), { stored: 'guest', profilePhotos });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 200);
  assertEquals([...profilePhotos], [`${B}/2.jpg`]);
  assertEquals(calls, ['remove', `delete ${A}`]);
});

Deno.test('removes the user’s RevenueCat customer before the user', async () => {
  const { admin, calls } = fakeAdmin(new Set(), { stored: 'guest' });
  const removeCustomer = (id: string) => {
    calls.push(`revenuecat ${id}`);
    return Promise.resolve();
  };

  const response = await handleDeleteRequest(post(), { ...noPassword(admin), removeCustomer });

  assertEquals(response.status, 200);
  assertEquals(calls, [`revenuecat ${A}`, `delete ${A}`]);
});

Deno.test('deletes a user without photos', async () => {
  const { admin, calls } = fakeAdmin(new Set(), { stored: 'guest' });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 200);
  assertEquals(calls, [`delete ${A}`]);
});

Deno.test('removes a photo uploaded while the user was being deleted', async () => {
  const objects = new Set<string>();
  const { admin } = fakeAdmin(objects, {
    stored: 'guest',
    uploadedLate: `${A}/late.jpg`,
  });

  await handleDeleteRequest(post(), noPassword(admin));

  assertEquals([...objects], []);
});

Deno.test(
  'answers that the user is deleted when only the last look at the photos fails',
  async () => {
    const { admin } = fakeAdmin(new Set(), {
      stored: 'guest',
      storageErrorAfter: true,
    });

    const response = await handleDeleteRequest(post(), noPassword(admin));

    assertEquals(response.status, 200);
  },
);

Deno.test('keeps the user when the photos cannot be removed', async () => {
  const { admin, calls } = fakeAdmin(new Set([`${A}/0.jpg`]), {
    stored: 'guest',
    storageError: true,
  });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 503);
  assertEquals(await response.json(), { error: 'unavailable' });
  assertEquals(calls, []);
});

Deno.test('says so when the user cannot be deleted', async () => {
  const { admin } = fakeAdmin(new Set(), {
    stored: 'guest',
    deleteError: { status: 500 },
  });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 503);
});

Deno.test('counts a user already gone as deleted', async () => {
  const { admin } = fakeAdmin(new Set(), {
    stored: 'guest',
    deleteError: { status: 404 },
  });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 200);
});

Deno.test('takes only POST requests', async () => {
  const { admin, calls } = fakeAdmin(new Set([`${A}/0.jpg`]), {
    stored: 'guest',
  });

  const response = await handleDeleteRequest(
    new Request('http://localhost/delete-account'),
    noPassword(admin),
  );

  assertEquals(response.status, 405);
  assertEquals(calls, []);
});

const answer = (data: string) => ({ data, error: null });
const RIGHT = answer('right');
const CHANGED = (data: boolean) => ({ data, error: null });
const DOWN = { data: null, error: { message: 'down' } };

Deno.test('deletes an account with its code', async () => {
  const { admin, calls } = fakeAdmin(new Set(), {
    rpc: { check_account_deletion_code: RIGHT },
  });

  const response = await handleDeleteRequest(post({ code: '481027' }), account(admin));

  assertEquals(response.status, 200);
  assertEquals(calls, [
    `check_account_deletion_code ${A} ${await codeHash(A, '481027')}`,
    `delete ${A}`,
  ]);
});

Deno.test('keeps an account whose code is wrong', async () => {
  const { admin, calls } = fakeAdmin(new Set(), {
    rpc: { check_account_deletion_code: answer('wrong') },
  });

  const response = await handleDeleteRequest(post({ code: '000000' }), account(admin));

  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: 'wrong_code' });
  assertEquals(calls.length, 1);
});

Deno.test('deletes an account that signed in with its password just before', async () => {
  const { admin, calls } = fakeAdmin(new Set(), {
    rpc: { password_changed_lately: CHANGED(false) },
  });

  const response = await handleDeleteRequest(post({ signedIn: true }), account(admin));

  assertEquals(response.status, 200);
  assertEquals(calls, [`password_changed_lately ${A}`, `delete ${A}`]);
});

Deno.test('keeps an account whose sign-in with the password is not recent', async () => {
  for (const at of [now() - 61, undefined]) {
    const { admin, calls } = fakeAdmin(new Set(), {
      rpc: { password_changed_lately: CHANGED(false) },
    });

    const response = await handleDeleteRequest(post({ signedIn: true }), {
      ...account(admin),
      passwordSignInAt: at,
    });

    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: 'proof_required' });
    assertEquals(calls, []);
  }
});

Deno.test('keeps an account whose password changed lately', async () => {
  const { admin, calls } = fakeAdmin(new Set(), {
    rpc: { password_changed_lately: CHANGED(true) },
  });

  const response = await handleDeleteRequest(post({ signedIn: true }), account(admin));

  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: 'password_recently_changed' });
  assertEquals(calls, [`password_changed_lately ${A}`]);
});

Deno.test('keeps an account that brings no proof', async () => {
  // A session that signed in with the password just before proves nothing unless the request says
  // it confirms with it, so a request sent by mistake deletes nothing.
  for (const body of [
    undefined,
    {},
    { code: '12345' },
    { code: 481027 },
    { password: 'secret' },
    { signedIn: 'yes' },
  ]) {
    const { admin, calls } = fakeAdmin(new Set());

    const response = await handleDeleteRequest(post(body), account(admin));

    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: 'proof_required' });
    assertEquals(calls, []);
  }
});

Deno.test('keeps an account when its proof cannot be checked', async () => {
  for (const [body, rpc] of [
    [{ code: '481027' }, { check_account_deletion_code: DOWN }],
    [{ signedIn: true }, { password_changed_lately: DOWN }],
  ] as const) {
    const { admin, calls } = fakeAdmin(new Set(), { rpc });

    const response = await handleDeleteRequest(post(body), account(admin));

    assertEquals(response.status, 503);
    assertEquals(calls.length, 1);
  }
});

Deno.test('asks a guest for no proof', async () => {
  const { admin, calls } = fakeAdmin(new Set(), { stored: 'guest' });

  const response = await handleDeleteRequest(post({ code: '000000' }), noPassword(admin));

  assertEquals(response.status, 200);
  assertEquals(calls, [`delete ${A}`]);
});

Deno.test('tells an expired code and too many wrong codes apart', async () => {
  for (const [said, refusal, status] of [
    ['expired', 'code_expired', 410],
    ['too_many', 'too_many_tries', 429],
  ] as const) {
    const { admin, calls } = fakeAdmin(new Set(), {
      rpc: { check_account_deletion_code: answer(said) },
    });

    const response = await handleDeleteRequest(post({ code: '481027' }), account(admin));

    assertEquals(response.status, status);
    assertEquals(await response.json(), { error: refusal });
    assertEquals(calls.length, 1);
  }
});

Deno.test('counts an account already gone as deleted, without asking for proof', async () => {
  const { admin, calls } = fakeAdmin(new Set(), {
    gone: true,
  });

  const response = await handleDeleteRequest(post({ code: '481027' }), account(admin));

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: true });
  assertEquals(calls, []);
});

Deno.test('asks for proof when a token still says guest after the account was made', async () => {
  // The token's claims are not read: the stored user is an account, which needs proof.
  const { admin, calls } = fakeAdmin(new Set());

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: 'proof_required' });
  assertEquals(calls, []);
});

Deno.test('deletes nothing when Auth cannot say who the user is', async () => {
  const { admin, calls } = fakeAdmin(new Set(), { readError: true });

  const response = await handleDeleteRequest(post(), noPassword(admin));

  assertEquals(response.status, 503);
  assertEquals(calls, []);
});

Deno.test('reads when the session signed in with a password from the token’s claims', () => {
  assertEquals(
    passwordSignInFromClaims({
      amr: [
        { method: 'otp', timestamp: 1 },
        { method: 'password', timestamp: 2 },
      ],
    }),
    2,
  );
  for (const claims of [
    null,
    {},
    { amr: 'password' },
    { amr: [{ method: 'otp', timestamp: 1 }] },
    { amr: [{ method: 'password', timestamp: '2' }] },
    { amr: [null] },
  ]) {
    assertEquals(passwordSignInFromClaims(claims), undefined);
  }
});

/** A key made for these tests, in the PEM of Apple's .p8 file. */
async function appleKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
  ]);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return {
    keyId: 'K7C28V42XZ',
    teamId: 'TEAM123456',
    privateKey: `-----BEGIN PRIVATE KEY-----\n${btoa(
      String.fromCharCode(...pkcs8),
    )}\n-----END PRIVATE KEY-----`,
  };
}

/** A stand-in for Apple: the token for `sub`, or Apple's refusal, then the revoke's answer. */
function fakeApple(token: { sub: string } | 'invalid_grant', revoked = true) {
  const urls: string[] = [];
  const fetcher = ((url: string) => {
    urls.push(url);
    if (url.endsWith('/auth/revoke')) {
      return Promise.resolve(new Response(null, { status: revoked ? 200 : 503 }));
    }
    if (token === 'invalid_grant') {
      return Promise.resolve(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    }
    const idToken = `${btoa('{}')}.${btoa(JSON.stringify(token))}.signature`;
    return Promise.resolve(Response.json({ refresh_token: 'refresh', id_token: idToken }));
  }) as typeof fetch;
  return { fetcher, urls };
}

const confirmedWithApple = {
  apple: { code: 'apple-code', clientId: 'com.benchbite.app' },
};

Deno.test(
  'deletes an account confirmed with its Apple Account, after revoking Apple’s token',
  async () => {
    const { admin, calls } = fakeAdmin(new Set(), { appleId: 'apple-a' });
    const apple = fakeApple({ sub: 'apple-a' });

    const response = await handleDeleteRequest(post(confirmedWithApple), {
      ...noPassword(admin),
      appleKey: await appleKey(),
      fetcher: apple.fetcher,
    });

    assertEquals(response.status, 200);
    assertEquals(apple.urls, [
      'https://appleid.apple.com/auth/token',
      'https://appleid.apple.com/auth/revoke',
    ]);
    assertEquals(calls.includes(`delete ${A}`), true);
  },
);

Deno.test('deletes nothing when another Apple Account confirms, and leaves its grant', async () => {
  const { admin, calls } = fakeAdmin(new Set(), { appleId: 'apple-a' });
  const apple = fakeApple({ sub: 'apple-b' });

  const response = await handleDeleteRequest(post(confirmedWithApple), {
    ...noPassword(admin),
    appleKey: await appleKey(),
    fetcher: apple.fetcher,
  });

  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: 'apple_mismatch' });
  assertEquals(apple.urls, ['https://appleid.apple.com/auth/token']);
  assertEquals(calls, []);
});

Deno.test('deletes nothing when Apple refuses the code, or its token stays', async () => {
  for (const [apple, status, body] of [
    [fakeApple('invalid_grant'), 403, { error: 'apple_refused' }],
    [fakeApple({ sub: 'apple-a' }, false), 503, { error: 'unavailable' }],
  ] as const) {
    const { admin, calls } = fakeAdmin(new Set(), { appleId: 'apple-a' });
    const response = await handleDeleteRequest(post(confirmedWithApple), {
      ...noPassword(admin),
      appleKey: await appleKey(),
      fetcher: apple.fetcher,
    });
    assertEquals(response.status, status);
    assertEquals(await response.json(), body);
    assertEquals(calls, []);
  }
});

Deno.test('takes Apple as proof only for an account that signs in with Apple', async () => {
  const cases = [
    // No Apple identity: confirming with Apple proves nothing of this account.
    [{ appleId: undefined }, confirmedWithApple, 400, 'proof_required'],
    // A client id that is not the app's.
    [
      { appleId: 'apple-a' },
      { apple: { code: 'c', clientId: 'com.example' } },
      400,
      'proof_required',
    ],
  ] as const;
  for (const [options, body, status, error] of cases) {
    const { admin, calls } = fakeAdmin(new Set(), options);
    const apple = fakeApple({ sub: 'apple-a' });
    const response = await handleDeleteRequest(post(body), {
      ...noPassword(admin),
      appleKey: await appleKey(),
      fetcher: apple.fetcher,
    });
    assertEquals(response.status, status);
    assertEquals(await response.json(), { error });
    assertEquals(apple.urls, []);
    assertEquals(calls, []);
  }
});

Deno.test('says the service is unavailable while the Apple key is not set', async () => {
  const { admin, calls } = fakeAdmin(new Set(), { appleId: 'apple-a' });

  const response = await handleDeleteRequest(post(confirmedWithApple), noPassword(admin));

  assertEquals(response.status, 503);
  assertEquals(calls, []);
});
