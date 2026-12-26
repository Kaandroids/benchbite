import { assert, assertEquals, assertStringIncludes } from '@std/assert';

import type { Email } from '../_shared/email.ts';
import type { Client } from '../_shared/supabase.ts';
import { handleProfileReport, type ProfileReport } from './handler.ts';

const REPORT: ProfileReport = {
  id: 7,
  user_id: '00000000-0000-0000-0000-00000000000a',
  reported_id: '00000000-0000-0000-0000-00000000000b',
  reason: 'spam',
  name: 'Ben',
  username: 'ben',
  about: 'Buy my <pills>',
  photo_path: '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111.jpg',
  created_at: '2026-12-26T10:00:00Z',
};

/** A stand-in for the service role client, which reads the report and the photo. */
function context(
  report: ProfileReport | null | 'down' = REPORT,
  { photo = true, sendFails = false } = {},
) {
  const sent: Email[] = [];
  const admin = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve(
              report === 'down'
                ? { data: null, error: { message: 'down' } }
                : { data: report, error: null },
            ),
        }),
      }),
    }),
    storage: {
      from: () => ({
        download: () =>
          Promise.resolve(
            photo
              ? { data: new Blob([new Uint8Array([1, 2, 3])]), error: null }
              : { data: null, error: { message: 'Object not found' } },
          ),
      }),
    },
  } as unknown as Client;
  const send = (email: Email) => {
    sent.push(email);
    return sendFails ? Promise.reject(new Error('down')) : Promise.resolve();
  };
  return { sent, context: { admin, send } };
}

const request = (body: unknown, method = 'POST') =>
  new Request('http://functions.test/send-profile-report', {
    method,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });

Deno.test(
  'emails support the profile as reported, with its photo and how to remove it',
  async () => {
    const { sent, context: ctx } = context();
    const res = await handleProfileReport(request({ reportId: 7 }), ctx);
    assertEquals(res.status, 200);
    assertEquals(sent.length, 1);
    assertEquals(sent[0].to, 'support@benchbite.com');
    assertEquals(sent[0].subject, '[Profile report] Spam or advertising · @ben');
    assertStringIncludes(sent[0].text, 'About: Buy my <pills>');
    assertStringIncludes(sent[0].html, 'Buy my &#60;pills&#62;');
    assertStringIncludes(
      sent[0].text,
      "select public.remove_profile_content('00000000-0000-0000-0000-00000000000b', array['about'], 'spam', null);",
    );
    assertEquals(sent[0].attachments, [
      { filename: 'photo.jpg', contentType: 'image/jpeg', content: 'AQID' },
    ]);
  },
);

Deno.test('sends without the photo once Storage has it no more', async () => {
  const { sent, context: ctx } = context(REPORT, { photo: false });
  const res = await handleProfileReport(request({ reportId: 7 }), ctx);
  assertEquals(res.status, 200);
  assertStringIncludes(sent[0].text, 'Photo: no longer in Storage');
  assertEquals(sent[0].attachments, undefined);
});

Deno.test('sends nothing for a report gone with the reported account', async () => {
  const { sent, context: ctx } = context(null);
  const res = await handleProfileReport(request({ reportId: 7 }), ctx);
  assertEquals(await res.json(), { sent: false });
  assertEquals(sent.length, 0);
});

Deno.test(
  'answers 503 when the report cannot be read or the email not sent, so it is seen',
  async () => {
    assertEquals(
      (await handleProfileReport(request({ reportId: 7 }), context('down').context)).status,
      503,
    );
    const failing = context(REPORT, { sendFails: true });
    assertEquals(
      (await handleProfileReport(request({ reportId: 7 }), failing.context)).status,
      503,
    );
  },
);

Deno.test('refuses anything but a POST with a report id', async () => {
  const { context: ctx } = context();
  assertEquals((await handleProfileReport(request(null, 'GET'), ctx)).status, 405);
  assertEquals((await handleProfileReport(request({ reportId: '7' }), ctx)).status, 400);
  assert((await handleProfileReport(request({}), ctx)).status === 400);
});

Deno.test('names what is missing: no photo, no name, a reporter since deleted', async () => {
  const { sent, context: ctx } = context({
    ...REPORT,
    reason: 'photo',
    user_id: null,
    name: null,
    username: null,
    about: null,
    photo_path: null,
  });
  await handleProfileReport(request({ reportId: 7 }), ctx);
  assertEquals(sent[0].subject, '[Profile report] Offensive photo');
  assertStringIncludes(sent[0].text, 'Name: —');
  assertStringIncludes(sent[0].text, 'Photo: none');
  assertStringIncludes(sent[0].text, 'Reported by: a deleted account');
  assertStringIncludes(sent[0].text, "array['photo'], 'photo', null");
  assertEquals(sent[0].attachments, undefined);
});
