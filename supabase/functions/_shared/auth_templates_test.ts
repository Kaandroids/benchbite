import { assertEquals, assertStringIncludes } from '@std/assert';

import { authCodeEmail, authTemplates } from './auth_templates.ts';
import { SITE_LOCALES } from './site.ts';

Deno.test(
  'the Auth templates in supabase/templates are the ones auth_templates.ts writes',
  async () => {
    for (const [file, text] of Object.entries(authTemplates())) {
      const written = await Deno.readTextFile(new URL(`../../templates/${file}`, import.meta.url));
      assertEquals(written, text, `${file} is out of date: run pnpm emails`);
    }
  },
);

Deno.test('each template leaves the code for Auth, in every language', () => {
  for (const text of Object.values(authTemplates())) {
    assertEquals(text.split('{{ .Token }}').length - 1, SITE_LOCALES.length);
    SITE_LOCALES.filter((locale) => locale !== 'en').forEach((locale, i) => {
      assertStringIncludes(text, `{{ ${i === 0 ? 'if' : 'else if'} eq .Data.locale "${locale}" }}`);
    });
  }
});

Deno.test("writes an Auth email with its code, in the user's language, as HTML and text", () => {
  const email = authCodeEmail('password', 'de', 'kaan@example.com', '482913');
  assertEquals(email.to, 'kaan@example.com');
  assertEquals(email.subject, '482913 ist dein Benchbite-Code');
  assertStringIncludes(email.html, '>482913</p>');
  assertStringIncludes(email.html, 'Setze dein Passwort zurück');
  assertStringIncludes(email.text, '482913');
  assertEquals(email.html.includes('{{'), false);
});

Deno.test(
  "the subjects of supabase/config.toml, which Auth sends with when the hook is off, are the hook's",
  async () => {
    const config = await Deno.readTextFile(new URL('../../config.toml', import.meta.url));
    for (const locale of SITE_LOCALES) {
      // The subject as Go writes it, with the token in place of the code.
      const subject = authCodeEmail('account', locale, 'x', '{{ .Token }}').subject;
      assertStringIncludes(config, subject, `the ${locale} subject`);
    }
  },
);
