import { assertEquals, assertStringIncludes } from '@std/assert';

import type { Email } from '../_shared/email.ts';
import type { Client } from '../_shared/supabase.ts';
import { handleProfileRemoval } from './handler.ts';

const PHOTO = '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111.jpg';
const REMOVAL: {
  id: number;
  user_id: string;
  parts: string[];
  reason: string;
  note: string | null;
  photo_path: string | null;
  created_at: string;
} = {
  id: 3,
  user_id: '00000000-0000-0000-0000-00000000000b',
  parts: ['about', 'photo'],
  reason: 'spam',
  note: 'Ads are not allowed.',
  photo_path: PHOTO,
  created_at: '2026-12-26T10:00:00Z',
};

/** A stand-in for the service role client: the removal, Storage and the owner. */
function context(
  removal: typeof REMOVAL | null = REMOVAL,
  {
    locale = 'en',
    removeFails = false,
    sendFails = false,
    user = 'here' as 'here' | 'gone' | 'down',
  } = {},
) {
  const sent: Email[] = [];
  const removed: string[][] = [];
  const admin = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: removal, error: null }) }),
      }),
    }),
    storage: {
      from: () => ({
        remove: (paths: string[]) => {
          removed.push(paths);
          return Promise.resolve(
            removeFails ? { data: null, error: { message: 'down' } } : { data: [], error: null },
          );
        },
      }),
    },
    auth: {
      admin: {
        getUserById: () =>
          Promise.resolve(
            user === 'here'
              ? {
                  data: {
                    user: {
                      is_anonymous: false,
                      email: 'ben@example.com',
                      user_metadata: { locale },
                    },
                  },
                  error: null,
                }
              : { data: { user: null }, error: { status: user === 'gone' ? 404 : 500 } },
          ),
      },
    },
  } as unknown as Client;
  const send = (email: Email) => {
    sent.push(email);
    return sendFails ? Promise.reject(new Error('down')) : Promise.resolve();
  };
  return { sent, removed, context: { admin, send } };
}

const request = (body: unknown) =>
  new Request('http://functions.test/send-profile-removal', {
    method: 'POST',
    body: JSON.stringify(body),
  });

Deno.test('deletes the removed photo and tells the owner what was removed and why', async () => {
  const { sent, removed, context: ctx } = context();
  const res = await handleProfileRemoval(request({ removalId: 3 }), ctx);
  assertEquals(res.status, 200);
  assertEquals(removed, [[PHOTO]]);
  assertEquals(sent[0].to, 'ben@example.com');
  assertEquals(sent[0].subject, 'Something was removed from your Benchbite profile');
  assertStringIncludes(sent[0].text, '- Your photo\n\n- Your about text');
  assertStringIncludes(sent[0].text, 'Why: it was spam or advertising.');
  assertStringIncludes(sent[0].text, 'Our note: Ads are not allowed.');
  assertStringIncludes(sent[0].text, 'support@benchbite.com');
});

Deno.test('writes in the language the account was made in', async () => {
  const { sent, context: ctx } = context(REMOVAL, { locale: 'tr' });
  await handleProfileRemoval(request({ removalId: 3 }), ctx);
  assertEquals(sent[0].subject, 'Benchbite profilinden bir şey kaldırıldı');
  assertStringIncludes(sent[0].html, 'Spam ya da reklamdı.');
});

Deno.test(
  'tells the owner even when the photo cannot be deleted, as nothing calls again',
  async () => {
    const { sent, context: ctx } = context(REMOVAL, { removeFails: true });
    assertEquals((await handleProfileRemoval(request({ removalId: 3 }), ctx)).status, 200);
    assertEquals(sent.length, 1);
  },
);

Deno.test('does nothing for a removal gone with the account', async () => {
  const { sent, removed, context: ctx } = context(null);
  assertEquals(await (await handleProfileRemoval(request({ removalId: 3 }), ctx)).json(), {
    sent: false,
  });
  assertEquals([sent.length, removed.length], [0, 0]);
});

Deno.test('answers 503 when the email cannot be sent, and 400 without a removal id', async () => {
  const failing = context(REMOVAL, { sendFails: true });
  assertEquals(
    (await handleProfileRemoval(request({ removalId: 3 }), failing.context)).status,
    503,
  );
  assertEquals((await handleProfileRemoval(request({}), context().context)).status, 400);
});

Deno.test('tells of a removal without a photo or a note, in German', async () => {
  const {
    sent,
    removed,
    context: ctx,
  } = context(
    { ...REMOVAL, parts: ['name'], reason: 'impersonation', note: null, photo_path: null },
    { locale: 'de' },
  );
  await handleProfileRemoval(request({ removalId: 3 }), ctx);
  assertEquals(removed.length, 0);
  assertStringIncludes(sent[0].text, '- Dein Name');
  assertStringIncludes(sent[0].text, 'Es hat sich als jemand anderes ausgegeben.');
  assertEquals(sent[0].text.includes('Unsere Anmerkung'), false);
});

Deno.test(
  'tells no one once the account is gone, and answers 503 while Auth cannot say',
  async () => {
    const gone = context(REMOVAL, { user: 'gone' });
    assertEquals(
      await (await handleProfileRemoval(request({ removalId: 3 }), gone.context)).json(),
      {
        sent: false,
      },
    );
    const down = context(REMOVAL, { user: 'down' });
    assertEquals((await handleProfileRemoval(request({ removalId: 3 }), down.context)).status, 503);
  },
);
