export const en = {
  meta: {
    title: 'Benchbite: workouts and nutrition in one app',
    description:
      'Workouts and nutrition in one app, with a plan built around you and a coach to talk to.',
  },
  language: 'Language',
  hero: {
    title: ['Lift.', 'Eat.', 'Stay on plan.'],
    text: "Workouts and nutrition in one app, with a coach who doesn't just show your plan, but changes it with you.",
    soon: 'Coming soon to iOS and Android',
    greeting: "Hi, I'm Bite.",
    promise: 'I shape your plan with you.',
    biteAlt: 'Bite, a bitten white plate with a happy face',
  },
  day: {
    label: 'A day with Bite',
    plan: {
      nav: 'Plan',
      title: "Bite doesn't only read your plan. It helps write it.",
      text: 'Short on time, or away from your gym? Bite proposes new workouts, alternatives for other gear and changed targets. One tap from you, and the plan follows.',
      chips: ['New workouts', 'Other gear', 'New targets'],
      you: 'Only dumbbells this week, and 30 minutes a day.',
      bite: "Then let's change your week. Here's a proposal:",
      cardTitle: 'Dumbbell upper body',
      cardMeta: '5 exercises · about 30 min',
      cardAdd: 'Add to my plan',
      cardEdit: 'Edit',
    },
    breakfast: {
      nav: 'Breakfast',
      title: 'Breakfast is logged before the coffee is cold.',
      text: 'A big food library, your own foods and recipes, and targets that follow your weight.',
      alt: "The day's meals, macros and water",
    },
    lunch: {
      nav: 'Lunch',
      title: '"Three eggs and toast." Bite does the rest.',
      text: 'Describe a meal or send a photo, and get a card to add with a tap. You decide.',
      alt: 'A chat with Bite turning a described lunch into a card',
    },
    workout: {
      nav: 'Workout',
      title: 'Last time: 77.5 kg × 11. Beat it.',
      text: "About 870 exercises that show the muscles they train, last time's sets beside each set, a rest timer, and records per exercise.",
      alt: 'A workout in progress with sets and a rest timer',
    },
    progress: {
      nav: 'Progress',
      title: 'Streak kept. See you tomorrow.',
      text: 'Weight over time, monthly summaries, and streak freezes for the days life gets in the way.',
      alt: "The weight over three months and last month's summary",
    },
  },
  notFound: {
    title: 'Page not found',
    heading: 'We think Bite ate this page.',
    text: 'It is not here, or it never was. Sorry about that.',
    back: 'Go to the start',
    biteAlt: 'Bite looking sorry',
  },
  footer: {
    night: 'Good night. Same plan tomorrow.',
    question: 'Need anything before then?',
    biteAlt: 'Bite asleep',
    note: 'Benchbite does not replace medical advice.',
    links: 'More',
    privacy: 'Privacy',
    terms: 'Terms',
    imprint: 'Imprint',
    support: 'Support',
    deleteAccount: 'Delete account',
    withdrawConsent: 'Withdraw a consent',
    exportData: 'Export your data',
  },
  legal: {
    asOf: 'As of',
    onThisPage: 'On this page',
    translated: 'This is a translation. The German version prevails.',
    readGerman: 'Read the German version',
  },
  privacy: { title: 'Privacy policy' },
  terms: { title: 'Terms of use' },
  imprint: {
    title: 'Imprint',
    provider: 'Information under § 5 DDG',
    country: 'Germany',
    contact: 'Contact',
    email: 'Email',
    dispute: 'Consumer dispute resolution',
    disputeText:
      'We are neither willing nor obliged to take part in dispute resolution proceedings before a consumer arbitration board.',
  },
  connectHelp: {
    title: 'Use Benchbite in Claude or ChatGPT',
    text: 'Connect Benchbite to the assistant you use, and ask it about your training and eating, or have it log a meal. It needs premium.',
    address: 'The address to give it',
    copy: 'Copy',
    copied: 'Copied',
    claude: 'In Claude',
    claudeSteps: [
      'Open Settings, then Connectors.',
      'Choose Add custom connector, name it Benchbite and paste the address.',
      'Choose Connect, sign in with your Benchbite account and allow the access.',
    ],
    chatgpt: 'In ChatGPT',
    chatgptSteps: [
      'Open Settings, then Apps and connectors, and turn on developer mode under Advanced.',
      'Choose Create, name it Benchbite, paste the address and pick OAuth.',
      'Sign in with your Benchbite account and allow the access.',
    ],
    after:
      'The assistant then reads and changes your data when you ask it to. You see it in the app under Settings, Connected assistants, where you can disconnect it at any time.',
    abilities: 'What it can do',
    abilityList: [
      {
        title: 'Training',
        text: 'Read your plan, your workouts week by week, your records and your heart rate. Create or change a workout and its alternatives.',
      },
      {
        title: 'Eating',
        text: 'Read what you ate on a day, log a meal from a description or a photo, correct or delete an entry, and save recipes and favourites.',
      },
      {
        title: 'Weight and targets',
        text: 'Read and log your weight, and read or set your daily calories and macros.',
      },
      {
        title: 'Your week',
        text: 'Sum up a week: workouts done and missed, calories, protein and weight.',
      },
    ],
    limits:
      'It is told to check with you before it logs, changes or deletes anything. It cannot delete your account, change your subscription or see your password.',
    tryAsking: 'Try asking',
    prompts: [
      'How did my training go this week, and what did I miss?',
      'I had two eggs and a slice of toast for breakfast. Log it.',
      'Am I eating enough protein for my target? Look at the last five days.',
      'Add a home version of my Push workout with dumbbells only.',
    ],
    trouble: 'If something goes wrong',
    troubleList: [
      {
        question: 'It says I need premium',
        answer:
          'Connecting an assistant is part of premium. Start premium in the app under Settings, then connect again.',
      },
      {
        question: 'Signing in does not finish',
        answer:
          'Sign in with the account you use in the app. Signed up with Apple or Google? Continue with Apple or Google on the sign-in page. A guest has no account yet: create one in the app first.',
      },
      {
        question: 'It stopped working, or asks me to connect again',
        answer:
          'Remove Benchbite from your assistant’s connectors and add it again with the address above.',
      },
      {
        question: 'It cannot find a food or an exercise',
        answer:
          'Ask in English, German or Turkish, or name it in English. For a food it cannot find, it can estimate the values and save it as your own food.',
      },
    ],
    stuck: 'Still stuck?',
    stuckBefore: 'Write to us on the ',
    stuckLink: 'support page',
    stuckAfter: ', and say which assistant you use.',
    privacyBefore: 'How your data is handled when an assistant is connected: ',
    privacyLink: 'privacy policy',
    privacyAfter: ', section 7a.',
  },
  support: {
    title: 'How can we help?',
    text: 'Write to us and tell us your device and app version if something is not working.',
    app: 'Help with the app',
    privacy: 'Your data and privacy',
    questions: 'Common questions',
    deleteQuestion: 'How do I delete my account or guest data?',
    questionPlaceholder: '[QUESTION AND ANSWER]',
    form: {
      title: 'Send us a message',
      text: 'We reply to the address you give, usually within two working days.',
      topic: 'What is it about?',
      // Each key must be one of CONTACT_TOPICS in supabase/functions/_shared/contact.ts.
      topics: {
        question: 'A question',
        problem: 'Something isn’t working',
        privacy: 'My data and privacy',
        other: 'Something else',
      },
      email: 'Your email',
      emailPlaceholder: 'name@example.com',
      name: 'Your name',
      optional: '(optional)',
      message: 'Message',
      turnstile: 'Cloudflare Turnstile checks quietly that you are a person.',
      privacyLink: 'How we handle your message',
      send: 'Send message',
      sentTitle: 'Message sent',
      sentText: 'Thanks! We’ll reply to the address you gave, usually within two working days.',
      failedTitle: 'Your message couldn’t be sent',
      failedText:
        'Something went wrong, or several messages were sent from here today already. Write to us by email instead:',
      back: 'Back to support',
    },
  },
  deleteAccount: {
    title: 'Delete your Benchbite account',
    text: 'Accounts and guest data can be deleted in the app, or an account here with its email address. Deleting cannot be undone.',
    inApp: 'In the app',
    steps: [
      'Open Benchbite. If you have an account, log in first.',
      'Go to Settings and choose the option to delete your account or guest data.',
      'Confirm.',
    ],
    guestNote:
      'Using Benchbite as a guest? Delete your data in the app before removing it. Guest data has no email address, so we cannot find it later.',
    withoutApp: 'Without the app',
    withoutAppText:
      "Enter your account's email address. We'll send a link to it, and you confirm on the page it opens.",
    emailLabel: 'Email',
    emailPlaceholder: 'you@example.com',
    send: 'Send link',
    linkNote: 'The link works once, for 30 minutes.',
    kept: 'What is deleted and kept',
    keptItems: [
      {
        title: 'Deleted',
        text: 'Your account and everything that is yours, usually within 24 hours.',
      },
      {
        title: 'Kept for up to 45 days',
        text: "Copies of your account's data in our database's backups for up to 7 days and in our servers' logs for up to 7 days, and the email sender's records of the emails we sent you for up to 28 days, and in its backups up to 14 days longer. Files such as photos are not in the backups. The AI behind Bite is not among these services: the privacy policy says what it keeps. Records that limit how often emails and requests can be sent, such as a request on this page, are kept for up to 3 days.",
      },
      {
        title: 'Kept longer',
        text: 'Emails you wrote to us, until six months after your request is dealt with, three years for a request about data protection, and as long as tax law requires for purchases and refunds. Records of visits to this website and of the checks against bots hold your IP address but not your account; the privacy policy says how long they are kept.',
      },
      {
        title: 'Not ours to delete',
        text: 'Purchases and subscriptions, kept by the App Store or Google Play. Emails we sent you stay in your inbox. An AI assistant you connected, such as Claude or ChatGPT, leaves what it read with its provider, where you delete it.',
      },
    ],
  },
  deleteLink: {
    sentTitle: 'Check your email',
    sentText: 'If an account uses this address, we sent it a link to delete it.',
    sentHow:
      'Open the link on any device, then confirm on the page it opens. Opening it deletes nothing yet.',
    sentNote:
      "The link works once, for 30 minutes. Didn't get it? Check your spam folder, or ask again in a minute.",
    anotherEmail: 'Use another email',
    confirmTitle: 'Delete your account?',
    confirmText: "Everything below is deleted for good. It can't be brought back.",
    items: [
      'Your plan, workouts and history',
      'Meals, recipes and your own foods',
      'Weight, goals and progress',
      'Chats with Bite, photos and voice',
      'The notes Bite kept, and your exercise photos',
    ],
    subscription:
      'A subscription in the App Store or Google Play is not cancelled by this. Cancel it there to stop paying.',
    delete: 'Delete for good',
    keep: 'Keep my account',
    failed: "We couldn't delete it just now. Try again in a moment.",
    noLink: 'This page opens from the link in the email. Ask for a link on the delete page.',
    noScript:
      'This page needs JavaScript to read the link. You can also delete your account in the app.',
    doneTitle: 'Your account is deleted',
    doneText: 'Everything that was yours in Benchbite is gone. Thanks for training with us.',
    doneNote:
      'The app on your phone now starts again as a new guest. A store subscription keeps running until you cancel it in the App Store or Google Play.',
    backToStart: 'Back to the start',
    expiredTitle: 'This link no longer works',
    expiredText: 'This link ran out after 30 minutes, or was already used.',
    askAgain: 'Ask for a new link',
  },
  withdrawConsent: {
    title: 'Withdraw a consent',
    text: 'You can withdraw a consent you gave at any time. What was done with it before stays lawful.',
    inApp: 'In the app',
    steps: [
      'Open Benchbite and go to Settings.',
      'Under Privacy, choose Withdraw beside the consent.',
    ],
    guestNote:
      "Using Benchbite as a guest? Withdraw in the app. Guest data has no email address, so we can't find it here.",
    withoutApp: 'Without the app',
    withoutAppText:
      "Choose the consent and enter your account's email. We'll send a link, and you confirm on the page it opens.",
    consentLabel: 'Consent',
    consents: {
      ai: { title: 'AI features', text: 'Bite and meals from photos' },
      health: {
        title: 'Health data',
        text: 'Your profile and plan. Without it the app starts the setup again.',
      },
    },
    emailLabel: 'Email',
    emailPlaceholder: 'you@example.com',
    send: 'Send link',
    linkNote: 'The link works once, for 30 minutes.',
    deleteInstead: 'To end everything,',
    deleteLink: 'delete your account instead.',
  },
  withdrawLink: {
    sentTitle: 'Check your email',
    sentText: 'If an account uses this address, we sent it a link to withdraw the consent.',
    sentHow:
      'Open the link on any device, then confirm on the page it opens. Opening it changes nothing yet.',
    sentNote:
      "The link works once, for 30 minutes. Didn't get it? Check your spam folder, or ask again in a minute.",
    anotherEmail: 'Use another email',
    deletes: 'We delete',
    confirm: 'Withdraw and delete',
    keep: 'Keep it',
    health: {
      title: 'Withdraw your OK for health data?',
      text: "Benchbite can't build your plan without it. The app starts the setup again.",
      items: [
        'Your profile, weight and plan',
        'All workouts, meals and records',
        'Your chats with Bite, as they need this data too',
      ],
      stays:
        'your account, premium, and your own foods, recipes and exercises. To end them too, delete your account.',
    },
    ai: {
      title: 'Withdraw your OK for AI?',
      text: 'Bite and meals from photos stop, and we send nothing more to Google.',
      items: [
        'All your chats with Bite, with their photos and voice messages',
        "Bite's notebook about you",
      ],
      stays: "meals you've logged, also those from photos.",
    },
    staysLabel: 'Stays:',
    failed: "We couldn't withdraw it just now. Try again in a moment.",
    noLink: 'This page opens from the link in the email. Ask for a link on the withdraw page.',
    noScript:
      'This page needs JavaScript to read the link. You can also withdraw the consent in the app.',
    doneTitle: 'Your consent is withdrawn',
    doneText: 'We deleted what it covered. Your account stays.',
    doneNote:
      'The app on your phone sees it the next time you open it. You can give the consent again there at any time.',
    backToStart: 'Back to the start',
    expiredTitle: 'This link no longer works',
    expiredText: 'This link ran out after 30 minutes, or was already used.',
    askAgain: 'Ask for a new link',
  },
  exportData: {
    title: 'Export your data',
    text: 'Get a copy of everything Benchbite keeps about you, as one file.',
    inApp: 'In the app',
    steps: ['Open Benchbite and go to Settings.', 'Under Privacy, choose Export beside Your data.'],
    guestNote:
      "Using Benchbite as a guest? Export in the app. Guest data has no email address, so we can't find it here.",
    withoutApp: 'Without the app',
    withoutAppText:
      "Enter your account's email. We'll send a link, and you download the file on the page it opens.",
    emailLabel: 'Email',
    emailPlaceholder: 'you@example.com',
    send: 'Send link',
    linkNote: 'The link works for 30 minutes.',
    holds: 'In the file',
    holdsText:
      'Profile, goal and weights; your plan, workouts and records; meals, water and steps; your own foods, recipes and exercises; chats with Bite with their photos and voice messages, its notebook and what each answer used; your consents. A ZIP: your data as JSON, a format other apps read, and your photos and voice messages.',
  },
  exportLink: {
    sentTitle: 'Check your email',
    sentText: 'If an account uses this address, we sent it a link to download its data.',
    sentHow: 'Open the link on any device, then download the file on the page it opens.',
    sentNote:
      "The link works for 30 minutes. Didn't get it? Check your spam folder, or ask again in a minute.",
    anotherEmail: 'Use another email',
    downloadTitle: 'Download your data',
    downloadText: 'The file holds your health data. Keep it somewhere safe.',
    downloadNote:
      'One ZIP with everything listed on the export page: your data as JSON, and your photos and voice messages.',
    download: 'Download',
    backToStart: 'Back to the start',
    again: 'The link works for 30 minutes, so you can download again if it fails.',
    failed: "We couldn't make the file just now. Try again in a moment.",
    limited: 'You can download your data twice an hour. Try again later.',
    noLink: 'This page opens from the link in the email. Ask for a link on the export page.',
    noScript:
      'This page needs JavaScript to read the link. You can also export your data in the app.',
    expiredTitle: 'This link no longer works',
    expiredText: 'This link ran out after 30 minutes.',
    askAgain: 'Ask for a new link',
  },
  // The consent page's text. A change to what it says the assistant can see or do raises
  // public.assistant_consent_version() in a migration, which the consents record (#898).
  connect: {
    title: 'Connect an assistant',
    loading: 'Loading…',
    signInTitle: 'Sign in to connect your assistant',
    signInText:
      'An assistant asks to connect to your Benchbite account. Sign in with the account you use in the app.',
    email: 'Email',
    emailPlaceholder: 'you@example.com',
    password: 'Password',
    signIn: 'Sign in',
    forgot: 'Forgot your password? Reset it in the app.',
    wrongPassword: "This email and password don't match an account.",
    captcha: 'A check by Cloudflare keeps bots out.',
    or: 'or',
    continueApple: 'Continue with Apple',
    continueGoogle: 'Continue with Google',
    noAccount:
      'No account yet? Connecting an assistant comes with Premium. Create your account and start Premium in the Benchbite app.',
    allowTitle: 'Connect {client} to your Benchbite account?',
    allowText: '{client} asks for access to your account.',
    returnsTo: 'Returns to',
    signedInAs: 'Signed in as',
    otherAccount: 'Use another account',
    canTitle: '{client} will be able to',
    can: [
      'See your workouts, records, heart rate and history',
      'See your meals, targets, weight and body measurements, with your body fat',
      'Add, correct and delete meals, save and change recipes, save favourites, and log your weight and body measurements',
      'Create, change and archive workouts and their alternatives, and change your targets',
    ],
    cannot:
      'It cannot start, finish or correct a workout, delete a workout or a recipe, or change your subscription.',
    provider:
      'Your workouts, meals, weight and body measurements go to the company that runs {client}, and are handled under its terms. You can disconnect it any time in {client}, or in Benchbite’s settings.',
    allow: 'Allow',
    deny: "Don't allow",
    privacy: 'How Benchbite handles your data:',
    privacyLink: 'Privacy policy',
    premiumTitle: 'Connecting {client} comes with Premium',
    premiumText:
      'Your account has no Premium. Start it in the Benchbite app, then connect {client} again.',
    back: 'Back to {client}',
    connectedTitle: '{client} is connected',
    connectedText:
      'Taking you back to {client}. Ask it about your training, or tell it what you ate.',
    notHappening: 'Nothing happening?',
    goBack: 'Go back to {client}',
    expiredTitle: 'This link no longer works',
    expiredText:
      'It was used already or waited too long. Start connecting again from your assistant, and it opens a new one.',
    failed: 'Something went wrong. Try again in a moment.',
    tryAgain: 'Try again',
    noScript: 'This page needs JavaScript to sign you in.',
  },
};

export type Messages = typeof en;
