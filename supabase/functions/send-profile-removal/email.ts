// The email that tells the owner of a profile what was removed from it (#970, ADR 0240), in the
// app's language, in the layout of _shared/account_email.ts: what, why, and how to object.
import { accountEmailHtml, note, paragraph, points } from '../_shared/account_email.ts';
import type { Database } from '../_shared/database.types.ts';
import type { Email } from '../_shared/email.ts';
import type { SiteLocale } from '../_shared/site.ts';

export type Removal = {
  parts: string[];
  reason: Database['public']['Enums']['profile_report_reason'];
  /** Support's own words, as written. */
  note: string | null;
};

type Part = 'photo' | 'about' | 'name' | 'username';
const PARTS: readonly Part[] = ['photo', 'about', 'name', 'username'];

const COPY = {
  en: {
    subject: 'Something was removed from your Benchbite profile',
    title: 'We removed part of your profile',
    removed: 'We removed this from your profile, which your friends see:',
    parts: {
      photo: 'Your photo',
      about: 'Your about text',
      name: 'Your name',
      username: 'Your username',
    },
    because: 'Why: ',
    reasons: {
      photo: 'the photo breaks the rules for profiles in our terms.',
      text: 'the text breaks the rules for profiles in our terms.',
      impersonation: 'it pretended to be someone else.',
      spam: 'it was spam or advertising.',
      other: 'it breaks the rules for profiles in our terms.',
    },
    from: 'Our note: ',
    again: 'You can add something new in Settings, within the rules.',
    object: 'Think this is a mistake? Write to support@benchbite.com and we will look at it again.',
  },
  de: {
    subject: 'Aus deinem Benchbite-Profil wurde etwas entfernt',
    title: 'Wir haben einen Teil deines Profils entfernt',
    removed: 'Wir haben das aus deinem Profil entfernt, das deine Freunde sehen:',
    parts: {
      photo: 'Dein Foto',
      about: 'Dein Text über dich',
      name: 'Dein Name',
      username: 'Dein Benutzername',
    },
    because: 'Warum: ',
    reasons: {
      photo: 'Das Foto verstößt gegen die Regeln für Profile in unseren Nutzungsbedingungen.',
      text: 'Der Text verstößt gegen die Regeln für Profile in unseren Nutzungsbedingungen.',
      impersonation: 'Es hat sich als jemand anderes ausgegeben.',
      spam: 'Es war Spam oder Werbung.',
      other: 'Es verstößt gegen die Regeln für Profile in unseren Nutzungsbedingungen.',
    },
    from: 'Unsere Anmerkung: ',
    again: 'In den Einstellungen kannst du im Rahmen der Regeln etwas Neues eintragen.',
    object:
      'Hältst du das für einen Fehler? Schreib an support@benchbite.com, dann sehen wir es uns noch einmal an.',
  },
  tr: {
    subject: 'Benchbite profilinden bir şey kaldırıldı',
    title: 'Profilinin bir kısmını kaldırdık',
    removed: 'Arkadaşlarının gördüğü profilinden şunu kaldırdık:',
    parts: {
      photo: 'Fotoğrafın',
      about: 'Hakkında yazın',
      name: 'Adın',
      username: 'Kullanıcı adın',
    },
    because: 'Neden: ',
    reasons: {
      photo: 'Fotoğraf, kullanım koşullarımızdaki profil kurallarına aykırı.',
      text: 'Yazı, kullanım koşullarımızdaki profil kurallarına aykırı.',
      impersonation: 'Başka biri gibi görünüyordu.',
      spam: 'Spam ya da reklamdı.',
      other: 'Kullanım koşullarımızdaki profil kurallarına aykırı.',
    },
    from: 'Notumuz: ',
    again: 'Ayarlar’dan, kurallara uygun yeni bir şey ekleyebilirsin.',
    object:
      'Bunun bir hata olduğunu mu düşünüyorsun? support@benchbite.com adresine yaz, tekrar bakalım.',
  },
} satisfies Record<SiteLocale, unknown>;

export function removalEmail(removal: Removal, locale: SiteLocale, to: string): Email {
  const copy = COPY[locale];
  // The English reason starts lower case after "Why: ", the others as a sentence of their own.
  const why = `${copy.because}${copy.reasons[removal.reason]}`;
  const removed = PARTS.filter((part) => removal.parts.includes(part)).map(
    (part) => copy.parts[part],
  );
  const lines = [
    copy.removed,
    ...removed.map((part) => `- ${part}`),
    why,
    ...(removal.note ? [`${copy.from}${removal.note}`] : []),
    copy.again,
    copy.object,
  ];
  const html = accountEmailHtml(locale, copy.title, [
    paragraph(copy.removed),
    points(removed),
    paragraph(why),
    ...(removal.note ? [paragraph(`${copy.from}${removal.note}`)] : []),
    paragraph(copy.again),
    note(copy.object),
  ]);
  return {
    to,
    subject: copy.subject,
    html,
    text: [copy.title, ...lines].join('\n\n'),
  };
}
