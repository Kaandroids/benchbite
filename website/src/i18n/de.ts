import type { Messages } from './en';

export const de: Messages = {
  meta: {
    title: 'Benchbite: Training und Ernährung in einer App',
    description:
      'Training und Ernährung in einer App, mit einem Plan, der zu dir passt, und einem Coach zum Reden.',
  },
  language: 'Sprache',
  hero: {
    title: ['Heben.', 'Essen.', 'Dranbleiben.'],
    text: 'Training und Ernährung in einer App, mit einem Coach, der deinen Plan nicht nur zeigt, sondern ihn mit dir ändert.',
    soon: 'Bald für iOS und Android',
    greeting: 'Hi, ich bin Bite.',
    promise: 'Ich gestalte deinen Plan mit dir.',
    biteAlt: 'Bite, ein angebissener weißer Teller mit fröhlichem Gesicht',
  },
  day: {
    label: 'Ein Tag mit Bite',
    plan: {
      nav: 'Plan',
      title: 'Bite liest deinen Plan nicht nur. Bite schreibt ihn mit.',
      text: 'Wenig Zeit oder nicht im Gym? Bite schlägt neue Trainings, Alternativen für andere Geräte und neue Ziele vor. Ein Tipp von dir, und der Plan zieht mit.',
      chips: ['Neue Trainings', 'Andere Geräte', 'Neue Ziele'],
      you: 'Diese Woche nur Kurzhanteln und 30 Minuten am Tag.',
      bite: 'Dann ändern wir deine Woche. Mein Vorschlag:',
      cardTitle: 'Oberkörper mit Kurzhanteln',
      cardMeta: '5 Übungen · etwa 30 Min.',
      cardAdd: 'Zu meinem Plan',
      cardEdit: 'Ändern',
    },
    breakfast: {
      nav: 'Frühstück',
      title: 'Das Frühstück ist eingetragen, bevor der Kaffee kalt ist.',
      text: 'Eine große Lebensmitteldatenbank, eigene Lebensmittel und Rezepte und Ziele, die deinem Gewicht folgen.',
      alt: 'Die Mahlzeiten des Tages, Makros und Wasser',
    },
    lunch: {
      nav: 'Mittagessen',
      title: '„Drei Eier und Toast.“ Bite macht den Rest.',
      text: 'Beschreibe eine Mahlzeit oder schicke ein Foto und erhalte eine Karte, die du mit einem Tipp hinzufügst. Du entscheidest.',
      alt: 'Ein Chat mit Bite, der ein beschriebenes Mittagessen in eine Karte verwandelt',
    },
    workout: {
      nav: 'Training',
      title: 'Letztes Mal: 77,5 kg × 11. Schlag das.',
      text: 'Rund 870 Übungen, die zeigen, welche Muskeln sie trainieren, die Sätze vom letzten Mal neben jedem Satz, ein Pausentimer und Rekorde pro Übung.',
      alt: 'Ein laufendes Training mit Sätzen und Pausentimer',
    },
    progress: {
      nav: 'Fortschritt',
      title: 'Serie gehalten. Bis morgen.',
      text: 'Gewicht im Zeitverlauf, Monatsübersichten und Freezes für Tage, an denen das Leben dazwischenkommt.',
      alt: 'Das Gewicht über drei Monate und die Übersicht des letzten Monats',
    },
  },
  notFound: {
    title: 'Seite nicht gefunden',
    heading: 'Wir glauben, Bite hat diese Seite gegessen.',
    text: 'Sie ist nicht hier oder war es nie. Tut uns leid.',
    back: 'Zum Start',
    biteAlt: 'Bite schaut entschuldigend',
  },
  footer: {
    night: 'Gute Nacht. Morgen derselbe Plan.',
    question: 'Brauchst du vorher noch etwas?',
    biteAlt: 'Bite schläft',
    note: 'Benchbite ersetzt keine ärztliche Beratung.',
    links: 'Mehr',
    privacy: 'Datenschutz',
    terms: 'AGB',
    imprint: 'Impressum',
    support: 'Support',
    deleteAccount: 'Konto löschen',
    withdrawConsent: 'Einwilligung widerrufen',
    exportData: 'Daten exportieren',
  },
  legal: {
    asOf: 'Stand',
    onThisPage: 'Auf dieser Seite',
    translated: 'Dies ist eine Übersetzung. Maßgeblich ist die deutsche Fassung.',
    readGerman: 'Deutsche Fassung lesen',
  },
  privacy: { title: 'Datenschutzerklärung' },
  terms: { title: 'Nutzungsbedingungen' },
  imprint: {
    title: 'Impressum',
    provider: 'Angaben gemäß § 5 DDG',
    country: 'Deutschland',
    contact: 'Kontakt',
    email: 'E-Mail',
    dispute: 'Verbraucherstreitbeilegung',
    disputeText:
      'Wir sind weder bereit noch verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.',
  },
  connectHelp: {
    title: 'Benchbite in Claude oder ChatGPT nutzen',
    text: 'Verbinde Benchbite mit dem Assistenten, den du nutzt, und frag ihn nach deinem Training und deiner Ernährung oder lass ihn eine Mahlzeit eintragen. Dafür brauchst du Premium.',
    address: 'Die Adresse, die du ihm gibst',
    copy: 'Kopieren',
    copied: 'Kopiert',
    claude: 'In Claude',
    claudeSteps: [
      'Öffne die Einstellungen, dann Konnektoren.',
      'Wähle „Benutzerdefinierten Konnektor hinzufügen“, nenne ihn Benchbite und füge die Adresse ein.',
      'Wähle „Verbinden“, melde dich mit deinem Benchbite-Konto an und erlaube den Zugriff.',
    ],
    chatgpt: 'In ChatGPT',
    chatgptSteps: [
      'Öffne die Einstellungen, dann „Apps und Konnektoren“, und schalte unter „Erweitert“ den Entwicklermodus ein.',
      'Wähle „Erstellen“, nenne ihn Benchbite, füge die Adresse ein und wähle OAuth.',
      'Melde dich mit deinem Benchbite-Konto an und erlaube den Zugriff.',
    ],
    after:
      'Der Assistent liest und ändert dann deine Daten, wenn du ihn darum bittest. Du siehst ihn in der App unter Einstellungen, Verbundene Assistenten, wo du ihn jederzeit trennen kannst.',
    abilities: 'Was er kann',
    abilityList: [
      {
        title: 'Training',
        text: 'Deinen Plan, deine Workouts Woche für Woche, deine Rekorde und deine Herzfrequenz lesen. Ein Workout und seine Alternativen anlegen oder ändern.',
      },
      {
        title: 'Ernährung',
        text: 'Lesen, was du an einem Tag gegessen hast, eine Mahlzeit aus einer Beschreibung oder einem Foto eintragen, einen Eintrag korrigieren oder löschen und Rezepte und Favoriten speichern.',
      },
      {
        title: 'Gewicht und Ziele',
        text: 'Dein Gewicht lesen und eintragen und deine täglichen Kalorien und Makros lesen oder festlegen.',
      },
      {
        title: 'Deine Woche',
        text: 'Eine Woche zusammenfassen: erledigte und verpasste Workouts, Kalorien, Protein und Gewicht.',
      },
    ],
    limits:
      'Er ist angewiesen, dich zu fragen, bevor er etwas einträgt, ändert oder löscht. Er kann dein Konto nicht löschen, dein Abo nicht ändern und dein Passwort nicht sehen.',
    tryAsking: 'Frag ihn zum Beispiel',
    prompts: [
      'Wie lief mein Training diese Woche, und was habe ich verpasst?',
      'Ich hatte zwei Eier und eine Scheibe Toast zum Frühstück. Trag das ein.',
      'Esse ich genug Protein für mein Ziel? Schau dir die letzten fünf Tage an.',
      'Leg eine Version meines Push-Workouts für zu Hause an, nur mit Kurzhanteln.',
    ],
    trouble: 'Wenn etwas nicht klappt',
    troubleList: [
      {
        question: 'Er sagt, ich brauche Premium',
        answer:
          'Einen Assistenten zu verbinden gehört zu Premium. Starte Premium in der App unter Einstellungen und verbinde ihn dann erneut.',
      },
      {
        question: 'Die Anmeldung wird nicht fertig',
        answer:
          'Melde dich mit dem Konto an, das du in der App nutzt. Mit Apple oder Google registriert? Melde dich auf der Anmeldeseite mit Apple oder Google an. Als Gast hast du noch kein Konto: Lege zuerst in der App eines an.',
      },
      {
        question: 'Er funktioniert nicht mehr oder will neu verbunden werden',
        answer:
          'Entferne Benchbite aus den Konnektoren deines Assistenten und füge ihn mit der Adresse oben erneut hinzu.',
      },
      {
        question: 'Er findet ein Lebensmittel oder eine Übung nicht',
        answer:
          'Frag auf Deutsch, Englisch oder Türkisch, oder nenne es auf Englisch. Ein Lebensmittel, das er nicht findet, kann er schätzen und als dein eigenes speichern.',
      },
    ],
    stuck: 'Kommst du nicht weiter?',
    stuckBefore: 'Schreib uns auf der ',
    stuckLink: 'Support-Seite',
    stuckAfter: ' und sag uns, welchen Assistenten du nutzt.',
    privacyBefore: 'Wie deine Daten behandelt werden, wenn ein Assistent verbunden ist: ',
    privacyLink: 'Datenschutzerklärung',
    privacyAfter: ', Abschnitt 7a.',
  },
  support: {
    title: 'Wie können wir helfen?',
    text: 'Schreib uns und nenne dein Gerät und die App-Version, falls etwas nicht funktioniert.',
    app: 'Hilfe zur App',
    privacy: 'Deine Daten und Datenschutz',
    questions: 'Häufige Fragen',
    deleteQuestion: 'Wie lösche ich mein Konto oder meine Gastdaten?',
    questionPlaceholder: '[FRAGE UND ANTWORT]',
    form: {
      title: 'Schreib uns eine Nachricht',
      text: 'Wir antworten an die Adresse, die du angibst, meist innerhalb von zwei Werktagen.',
      topic: 'Worum geht es?',
      topics: {
        question: 'Eine Frage',
        problem: 'Etwas funktioniert nicht',
        privacy: 'Meine Daten und Datenschutz',
        other: 'Etwas anderes',
      },
      email: 'Deine E-Mail-Adresse',
      emailPlaceholder: 'name@beispiel.de',
      name: 'Dein Name',
      optional: '(optional)',
      message: 'Nachricht',
      turnstile: 'Cloudflare Turnstile prüft unauffällig, dass du ein Mensch bist.',
      privacyLink: 'Wie wir mit deiner Nachricht umgehen',
      send: 'Nachricht senden',
      sentTitle: 'Nachricht gesendet',
      sentText:
        'Danke! Wir antworten an die angegebene Adresse, meist innerhalb von zwei Werktagen.',
      failedTitle: 'Deine Nachricht konnte nicht gesendet werden',
      failedText:
        'Etwas ist schiefgelaufen, oder von hier wurden heute schon mehrere Nachrichten gesendet. Schreib uns stattdessen per E-Mail:',
      back: 'Zurück zum Support',
    },
  },
  deleteAccount: {
    title: 'Dein Benchbite-Konto löschen',
    text: 'Konten und Gastdaten lassen sich in der App löschen, ein Konto auch hier mit seiner E-Mail-Adresse. Das Löschen kann nicht rückgängig gemacht werden.',
    inApp: 'In der App',
    steps: [
      'Öffne Benchbite. Wenn du ein Konto hast, melde dich zuerst an.',
      'Gehe zu den Einstellungen und wähle die Option, dein Konto oder deine Gastdaten zu löschen.',
      'Bestätige.',
    ],
    guestNote:
      'Nutzt du Benchbite als Gast? Lösche deine Daten in der App, bevor du sie entfernst. Gastdaten haben keine E-Mail-Adresse, deshalb können wir sie später nicht finden.',
    withoutApp: 'Ohne die App',
    withoutAppText:
      'Gib die E-Mail-Adresse deines Kontos ein. Wir schicken einen Link dorthin, und du bestätigst auf der Seite, die er öffnet.',
    emailLabel: 'E-Mail',
    emailPlaceholder: 'du@beispiel.de',
    send: 'Link senden',
    linkNote: 'Der Link funktioniert einmal, 30 Minuten lang.',
    kept: 'Was gelöscht wird und was bleibt',
    keptItems: [
      {
        title: 'Gelöscht',
        text: 'Dein Konto und alles, was dir gehört, meist innerhalb von 24 Stunden.',
      },
      {
        title: 'Bis zu 45 Tage aufbewahrt',
        text: 'Kopien der Daten deines Kontos in den Backups unserer Datenbank bis zu 7 Tage und in den Logs unserer Server bis zu 7 Tage sowie die Einträge des E-Mail-Versanddienstes zu den E-Mails, die wir dir geschickt haben, bis zu 28 Tage und in seinen Backups bis zu 14 Tage länger. Dateien wie Fotos sind nicht in den Backups. Die KI hinter Bite gehört nicht zu diesen Diensten: Was sie aufbewahrt, steht in der Datenschutzerklärung. Einträge, die begrenzen, wie oft E-Mails und Anfragen gesendet werden können, etwa eine Anfrage auf dieser Seite, werden bis zu 3 Tage aufbewahrt.',
      },
      {
        title: 'Länger aufbewahrt',
        text: 'E-Mails, die du uns geschrieben hast, bis sechs Monate nach Erledigung deines Anliegens, bei Anfragen zum Datenschutz drei Jahre und bei Käufen und Erstattungen so lange, wie das Steuerrecht es verlangt. Aufzeichnungen über Besuche dieser Website und über die Prüfung auf Bots enthalten deine IP-Adresse, aber nicht dein Konto; wie lange sie aufbewahrt werden, steht in der Datenschutzerklärung.',
      },
      {
        title: 'Nicht von uns zu löschen',
        text: 'Käufe und Abos, die der App Store oder Google Play aufbewahren. E-Mails, die wir dir geschickt haben, bleiben in deinem Postfach. Was ein verbundener KI-Assistent wie Claude oder ChatGPT gelesen hat, liegt bei seinem Anbieter: Dort löschst du es.',
      },
    ],
  },
  deleteLink: {
    sentTitle: 'Schau in deine E-Mails',
    sentText:
      'Falls ein Konto diese Adresse nutzt, haben wir ihr einen Link zum Löschen geschickt.',
    sentHow:
      'Öffne den Link auf einem beliebigen Gerät und bestätige auf der Seite, die er öffnet. Das Öffnen löscht noch nichts.',
    sentNote:
      'Der Link funktioniert einmal, 30 Minuten lang. Nichts angekommen? Schau in deinen Spam-Ordner oder frag in einer Minute erneut.',
    anotherEmail: 'Andere E-Mail verwenden',
    confirmTitle: 'Dein Konto löschen?',
    confirmText: 'Alles hier wird endgültig gelöscht. Es lässt sich nicht wiederherstellen.',
    items: [
      'Dein Plan, deine Workouts und dein Verlauf',
      'Mahlzeiten, Rezepte und eigene Lebensmittel',
      'Gewicht, Ziele und Fortschritt',
      'Chats mit Bite, Fotos und Sprachnachrichten',
      'Die Notizen, die Bite angelegt hat, und deine Übungsfotos',
    ],
    subscription:
      'Ein Abo im App Store oder bei Google Play wird dadurch nicht gekündigt. Kündige es dort, um nicht mehr zu zahlen.',
    delete: 'Endgültig löschen',
    keep: 'Konto behalten',
    failed: 'Das Löschen hat gerade nicht geklappt. Versuch es gleich noch einmal.',
    noLink:
      'Diese Seite öffnet sich über den Link in der E-Mail. Fordere auf der Löschseite einen Link an.',
    noScript:
      'Diese Seite braucht JavaScript, um den Link zu lesen. Du kannst dein Konto auch in der App löschen.',
    doneTitle: 'Dein Konto ist gelöscht',
    doneText:
      'Alles, was dir in Benchbite gehörte, ist weg. Danke, dass du mit uns trainiert hast.',
    doneNote:
      'Die App auf deinem Handy startet jetzt als neuer Gast. Ein Abo läuft weiter, bis du es im App Store oder bei Google Play kündigst.',
    backToStart: 'Zur Startseite',
    expiredTitle: 'Dieser Link funktioniert nicht mehr',
    expiredText: 'Dieser Link ist nach 30 Minuten abgelaufen oder wurde schon benutzt.',
    askAgain: 'Neuen Link anfordern',
  },
  withdrawConsent: {
    title: 'Eine Einwilligung widerrufen',
    text: 'Du kannst eine erteilte Einwilligung jederzeit widerrufen. Was vorher auf ihrer Grundlage geschah, bleibt rechtmäßig.',
    inApp: 'In der App',
    steps: [
      'Öffne Benchbite und geh zu den Einstellungen.',
      'Wähle unter Datenschutz „Widerrufen“ neben der Einwilligung.',
    ],
    guestNote:
      'Nutzt du Benchbite als Gast? Widerrufe in der App. Gastdaten haben keine E-Mail-Adresse, deshalb finden wir sie hier nicht.',
    withoutApp: 'Ohne die App',
    withoutAppText:
      'Wähle die Einwilligung und gib die E-Mail-Adresse deines Kontos ein. Wir schicken einen Link, und du bestätigst auf der Seite, die er öffnet.',
    consentLabel: 'Einwilligung',
    consents: {
      ai: { title: 'KI-Funktionen', text: 'Bite und Mahlzeiten aus Fotos' },
      health: {
        title: 'Gesundheitsdaten',
        text: 'Dein Profil und Plan. Ohne sie beginnt die App die Einrichtung neu.',
      },
    },
    emailLabel: 'E-Mail',
    emailPlaceholder: 'du@beispiel.de',
    send: 'Link senden',
    linkNote: 'Der Link funktioniert einmal, 30 Minuten lang.',
    deleteInstead: 'Um alles zu beenden,',
    deleteLink: 'lösch stattdessen dein Konto.',
  },
  withdrawLink: {
    sentTitle: 'Schau in dein Postfach',
    sentText:
      'Wenn ein Konto diese Adresse nutzt, haben wir ihm einen Link zum Widerrufen geschickt.',
    sentHow:
      'Öffne den Link auf einem beliebigen Gerät und bestätige auf der Seite, die er öffnet. Das Öffnen ändert noch nichts.',
    sentNote:
      'Der Link funktioniert einmal, 30 Minuten lang. Nichts angekommen? Schau im Spam-Ordner nach oder frag in einer Minute noch einmal.',
    anotherEmail: 'Andere E-Mail verwenden',
    deletes: 'Wir löschen',
    confirm: 'Widerrufen und löschen',
    keep: 'Behalten',
    health: {
      title: 'Dein OK für Gesundheitsdaten widerrufen?',
      text: 'Ohne es kann Benchbite deinen Plan nicht erstellen. Die App beginnt die Einrichtung neu.',
      items: [
        'Dein Profil, Gewicht und Plan',
        'Alle Trainings, Mahlzeiten und Rekorde',
        'Deine Chats mit Bite, da sie diese Daten auch brauchen',
      ],
      stays:
        'dein Konto, Premium und deine eigenen Lebensmittel, Rezepte und Übungen. Um auch sie zu beenden, lösch dein Konto.',
    },
    ai: {
      title: 'Dein OK für KI widerrufen?',
      text: 'Bite und Mahlzeiten aus Fotos enden, und wir senden nichts mehr an Google.',
      items: [
        'Alle deine Chats mit Bite, mit ihren Fotos und Sprachnachrichten',
        'Bites Notizbuch über dich',
      ],
      stays: 'Mahlzeiten, die du eingetragen hast, auch aus Fotos.',
    },
    staysLabel: 'Bleibt:',
    failed: 'Der Widerruf hat gerade nicht geklappt. Versuch es gleich noch einmal.',
    noLink:
      'Diese Seite öffnet sich über den Link in der E-Mail. Fordere einen Link auf der Widerrufsseite an.',
    noScript:
      'Diese Seite braucht JavaScript, um den Link zu lesen. Du kannst die Einwilligung auch in der App widerrufen.',
    doneTitle: 'Deine Einwilligung ist widerrufen',
    doneText: 'Wir haben gelöscht, was auf ihr beruhte. Dein Konto bleibt.',
    doneNote:
      'Die App auf deinem Handy merkt es, wenn du sie das nächste Mal öffnest. Dort kannst du die Einwilligung jederzeit wieder erteilen.',
    backToStart: 'Zurück zum Start',
    expiredTitle: 'Dieser Link funktioniert nicht mehr',
    expiredText: 'Dieser Link ist nach 30 Minuten abgelaufen oder wurde schon benutzt.',
    askAgain: 'Neuen Link anfordern',
  },
  exportData: {
    title: 'Deine Daten exportieren',
    text: 'Hol dir eine Kopie von allem, was Benchbite über dich speichert, als eine Datei.',
    inApp: 'In der App',
    steps: [
      'Öffne Benchbite und geh zu den Einstellungen.',
      'Wähle unter Datenschutz „Exportieren“ neben Deine Daten.',
    ],
    guestNote:
      'Nutzt du Benchbite als Gast? Exportiere in der App. Gastdaten haben keine E-Mail-Adresse, deshalb finden wir sie hier nicht.',
    withoutApp: 'Ohne die App',
    withoutAppText:
      'Gib die E-Mail-Adresse deines Kontos ein. Wir schicken einen Link, und du lädst die Datei auf der Seite herunter, die er öffnet.',
    emailLabel: 'E-Mail',
    emailPlaceholder: 'du@beispiel.de',
    send: 'Link senden',
    linkNote: 'Der Link funktioniert 30 Minuten lang.',
    holds: 'In der Datei',
    holdsText:
      'Profil, Ziel und Gewichte; dein Plan, Trainings und Rekorde; Mahlzeiten, Wasser und Schritte; deine eigenen Lebensmittel, Rezepte und Übungen; Chats mit Bite mit ihren Fotos und Sprachnachrichten, sein Notizbuch und was jede Antwort verbraucht hat; deine Einwilligungen. Eine ZIP-Datei: deine Daten als JSON, ein Format, das andere Apps lesen, und deine Fotos und Sprachnachrichten.',
  },
  exportLink: {
    sentTitle: 'Schau in dein Postfach',
    sentText:
      'Wenn ein Konto diese Adresse nutzt, haben wir ihm einen Link zum Herunterladen seiner Daten geschickt.',
    sentHow:
      'Öffne den Link auf einem beliebigen Gerät und lade die Datei auf der Seite herunter, die er öffnet.',
    sentNote:
      'Der Link funktioniert 30 Minuten lang. Nichts angekommen? Schau im Spam-Ordner nach oder frag in einer Minute noch einmal.',
    anotherEmail: 'Andere E-Mail verwenden',
    downloadTitle: 'Deine Daten herunterladen',
    downloadText: 'Die Datei enthält deine Gesundheitsdaten. Bewahre sie sicher auf.',
    downloadNote:
      'Eine ZIP-Datei mit allem, was die Exportseite aufzählt: deine Daten als JSON und deine Fotos und Sprachnachrichten.',
    download: 'Herunterladen',
    backToStart: 'Zurück zum Start',
    again:
      'Der Link funktioniert 30 Minuten lang, du kannst also noch einmal herunterladen, wenn es nicht klappt.',
    failed: 'Die Datei konnte gerade nicht erstellt werden. Versuch es gleich noch einmal.',
    limited:
      'Du kannst deine Daten zweimal pro Stunde herunterladen. Versuch es später noch einmal.',
    noLink:
      'Diese Seite öffnet sich über den Link in der E-Mail. Fordere einen Link auf der Exportseite an.',
    noScript:
      'Diese Seite braucht JavaScript, um den Link zu lesen. Du kannst deine Daten auch in der App exportieren.',
    expiredTitle: 'Dieser Link funktioniert nicht mehr',
    expiredText: 'Dieser Link ist nach 30 Minuten abgelaufen.',
    askAgain: 'Neuen Link anfordern',
  },
  connect: {
    title: 'Einen Assistenten verbinden',
    loading: 'Wird geladen …',
    signInTitle: 'Melde dich an, um deinen Assistenten zu verbinden',
    signInText:
      'Ein Assistent möchte sich mit deinem Benchbite-Konto verbinden. Melde dich mit dem Konto an, das du in der App nutzt.',
    email: 'E-Mail',
    emailPlaceholder: 'du@beispiel.de',
    password: 'Passwort',
    signIn: 'Anmelden',
    forgot: 'Passwort vergessen? Setze es in der App zurück.',
    wrongPassword: 'Diese E-Mail und dieses Passwort passen zu keinem Konto.',
    captcha: 'Eine Prüfung von Cloudflare hält Bots fern.',
    or: 'oder',
    continueApple: 'Mit Apple fortfahren',
    continueGoogle: 'Weiter mit Google',
    noAccount:
      'Noch kein Konto? Einen Assistenten verbinden gehört zu Premium. Erstelle dein Konto und starte Premium in der Benchbite-App.',
    allowTitle: '{client} mit deinem Benchbite-Konto verbinden?',
    allowText: '{client} bittet um Zugriff auf dein Konto.',
    returnsTo: 'Kehrt zurück zu',
    signedInAs: 'Angemeldet als',
    otherAccount: 'Anderes Konto verwenden',
    canTitle: '{client} kann dann',
    can: [
      'deine Workouts, Rekorde, deinen Puls und deinen Verlauf sehen',
      'deine Mahlzeiten, Ziele, dein Gewicht und deine Körpermaße mit deinem Körperfett sehen',
      'Mahlzeiten eintragen, korrigieren und löschen, Rezepte speichern und ändern, Favoriten speichern und dein Gewicht und deine Körpermaße eintragen',
      'Workouts und ihre Alternativen erstellen, ändern und archivieren und deine Ziele ändern',
    ],
    cannot:
      'Er kann kein Workout starten, beenden oder nachträglich korrigieren, kein Workout und kein Rezept löschen und dein Abo nicht ändern.',
    provider:
      'Deine Workouts, Mahlzeiten, dein Gewicht und deine Körpermaße gehen an das Unternehmen hinter {client} und werden nach dessen Bedingungen verarbeitet. Du kannst die Verbindung jederzeit in {client} oder in den Einstellungen von Benchbite trennen.',
    allow: 'Erlauben',
    deny: 'Nicht erlauben',
    privacy: 'Wie Benchbite mit deinen Daten umgeht:',
    privacyLink: 'Datenschutzerklärung',
    premiumTitle: '{client} verbinden gehört zu Premium',
    premiumText:
      'Dein Konto hat kein Premium. Starte es in der Benchbite-App und verbinde {client} dann erneut.',
    back: 'Zurück zu {client}',
    connectedTitle: '{client} ist verbunden',
    connectedText:
      'Du kehrst zu {client} zurück. Frag nach deinem Training oder erzähl, was du gegessen hast.',
    notHappening: 'Passiert nichts?',
    goBack: 'Zurück zu {client}',
    expiredTitle: 'Dieser Link funktioniert nicht mehr',
    expiredText:
      'Er wurde schon benutzt oder hat zu lange gewartet. Starte das Verbinden erneut in deinem Assistenten, dann öffnet er einen neuen.',
    failed: 'Etwas ist schiefgelaufen. Versuch es gleich noch einmal.',
    tryAgain: 'Erneut versuchen',
    noScript: 'Diese Seite braucht JavaScript, um dich anzumelden.',
  },
};
