// The emails sent when an account's password is saved (#481, ADR 0167), in the app's language, in
// the layout of _shared/account_email.ts: a welcome for its first password, and a notice for any
// later one, which tells the owner of a change they did not make.
import { accountEmailHtml, divider, note, paragraph, points } from '../_shared/account_email.ts';
import type { Email } from '../_shared/email.ts';
import type { SiteLocale } from '../_shared/site.ts';

/**
 * Which email: the first password of an account made with an email, the first of one made with
 * Apple or Google (ADR 0186), or a later one.
 */
export type PasswordEmailKind = 'welcome' | 'added' | 'changed';

type Copy = {
  subject: string;
  title: string;
  body: string[];
  points?: string[];
  /** After the points. */
  after?: string;
  note: string;
};

const COPY = {
  welcome: {
    en: {
      subject: 'Welcome to Benchbite',
      title: 'Your account is ready',
      body: [
        'Welcome to Benchbite. Your plan, workouts, meals and progress are now kept with your account:',
      ],
      points: [
        'Sign in on a new phone and everything is there.',
        'Nothing is lost if you delete the app.',
      ],
      after: 'Sign in with this address and the password you just chose.',
      note: 'Didn’t create an account? Reset the password in the app with “Forgot your password?”, which signs out every other device, or write to support@benchbite.com.',
    },
    de: {
      subject: 'Willkommen bei Benchbite',
      title: 'Dein Konto ist bereit',
      body: [
        'Willkommen bei Benchbite. Dein Plan, deine Trainings, Mahlzeiten und Fortschritte sind jetzt bei deinem Konto gespeichert:',
      ],
      points: [
        'Melde dich auf einem neuen Handy an, und alles ist da.',
        'Nichts geht verloren, wenn du die App löschst.',
      ],
      after: 'Melde dich mit dieser Adresse und dem Passwort an, das du gerade gewählt hast.',
      note: 'Hast du kein Konto erstellt? Setze das Passwort in der App mit „Passwort vergessen?“ zurück, dann werden alle anderen Geräte abgemeldet, oder schreib an support@benchbite.com.',
    },
    tr: {
      subject: 'Benchbite’a hoş geldin',
      title: 'Hesabın hazır',
      body: [
        'Benchbite’a hoş geldin. Planın, antrenmanların, öğünlerin ve ilerlemen artık hesabında saklanıyor:',
      ],
      points: [
        'Yeni bir telefonda giriş yap, hepsi orada.',
        'Uygulamayı silsen de hiçbir şey kaybolmaz.',
      ],
      after: 'Bu adres ve az önce seçtiğin şifreyle giriş yap.',
      note: 'Hesap oluşturmadın mı? Uygulamada “Şifreni mi unuttun?” ile şifreyi sıfırla, diğer tüm cihazlarda oturum kapanır, ya da support@benchbite.com adresine yaz.',
    },
  },
  added: {
    en: {
      subject: 'A password was added to your Benchbite account',
      title: 'Your password is saved',
      body: [
        'Your Benchbite account now has a password. Log in with this address and the password, on any phone, or with Apple or Google as before.',
      ],
      note: 'Wasn’t you? Reset it in the app with “Forgot your password?”. That signs out every other device.',
    },
    de: {
      subject: 'Dein Benchbite-Konto hat jetzt ein Passwort',
      title: 'Dein Passwort ist gespeichert',
      body: [
        'Dein Benchbite-Konto hat jetzt ein Passwort. Melde dich mit dieser Adresse und dem Passwort an, auf jedem Handy, oder wie bisher mit Apple oder Google.',
      ],
      note: 'Warst du das nicht? Setze es in der App mit „Passwort vergessen?“ zurück. Dann werden alle anderen Geräte abgemeldet.',
    },
    tr: {
      subject: 'Benchbite hesabına bir şifre eklendi',
      title: 'Şifren kaydedildi',
      body: [
        'Benchbite hesabının artık bir şifresi var. Bu adres ve şifreyle her telefonda giriş yapabilirsin, ya da eskisi gibi Apple veya Google ile.',
      ],
      note: 'Bunu sen yapmadıysan uygulamada “Şifreni mi unuttun?” ile sıfırla. Diğer tüm cihazlarda oturum kapanır.',
    },
  },
  changed: {
    en: {
      subject: 'Your Benchbite password was changed',
      title: 'Your password was changed',
      body: ['The password of your Benchbite account was just changed.'],
      note: 'Wasn’t you? Reset it in the app with “Forgot your password?”. That signs out every other device.',
    },
    de: {
      subject: 'Dein Benchbite-Passwort wurde geändert',
      title: 'Dein Passwort wurde geändert',
      body: ['Das Passwort deines Benchbite-Kontos wurde gerade geändert.'],
      note: 'Warst du das nicht? Setze es in der App mit „Passwort vergessen?“ zurück. Dann werden alle anderen Geräte abgemeldet.',
    },
    tr: {
      subject: 'Benchbite şifren değiştirildi',
      title: 'Şifren değiştirildi',
      body: ['Benchbite hesabının şifresi az önce değiştirildi.'],
      note: 'Bunu sen yapmadıysan uygulamada “Şifreni mi unuttun?” ile sıfırla. Diğer tüm cihazlarda oturum kapanır.',
    },
  },
} satisfies Record<PasswordEmailKind, Record<SiteLocale, Copy>>;

export function passwordEmail(kind: PasswordEmailKind, locale: SiteLocale, to: string): Email {
  const copy: Copy = COPY[kind][locale];
  const parts = [
    ...copy.body.map(paragraph),
    ...(copy.points ? [points(copy.points)] : []),
    ...(copy.after ? [paragraph(copy.after)] : []),
    // The welcome is longer: a line sets its note apart.
    ...(kind === 'welcome' ? [divider()] : []),
    note(copy.note),
  ];
  const text = [
    copy.title,
    ...copy.body,
    ...(copy.points ?? []).map((point) => `- ${point}`),
    ...(copy.after ? [copy.after] : []),
    copy.note,
  ].join('\n\n');
  // Bite greets in the welcome alone, so that a notice of a change stays plain.
  const html = accountEmailHtml(locale, copy.title, parts, { bite: kind === 'welcome' });
  return { to, subject: copy.subject, html, text };
}
