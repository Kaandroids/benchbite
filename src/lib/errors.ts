// The codes the database raises for requests it refuses (BB001 to BB078 in the migrations, and
// some of Postgres's own), named by what they mean, for the ones the app tells apart.
const DB_ERRORS = {
  onboardingCompleted: 'BB001',
  tooYoung: 'BB002',
  noConsent: 'BB003',
  noTerms: 'BB059',
  noAiConsent: 'BB060',
  noHealthConsent: 'BB062',
  daysChanged: 'BB004',
  exerciseLimit: 'BB008',
  workoutLimit: 'BB009',
  logNotFound: 'BB013',
  moveDoesNotFit: 'BB019',
  closedDay: 'BB020',
  foodArchived: 'BB022',
  customFoodLimit: 'BB024',
  customFoodDeleted: 'BB025',
  customFoodTotalLimit: 'BB026',
  favouriteLimit: 'BB027',
  recipeLimit: 'BB028',
  recipeTotalLimit: 'BB029',
  recipeDeleted: 'BB030',
  alternativeLimit: 'BB041',
  alternativeInUse: 'BB042',
  alternativeLastOfEmpty: 'BB043',
  notesInUseLimit: 'BB046',
  notesKeptLimit: 'BB047',
  waitsForPremium: 'BB051',
  alternativeTotalLimit: 'BB052',
  devToolsOff: 'BB053',
  archiveWithPremium: 'BB054',
  noChoiceToMake: 'BB055',
  // Raised before any request of a build that is no longer supported (ADR 0157).
  unsupportedVersion: 'BB064',
  // The terms the user accepts are no longer the current ones (ADR 0158).
  notCurrentTerms: 'BB065',
  // The text the user consents to is no longer the current one (ADR 0159).
  notCurrentConsent: 'BB066',
  // Friends need a username first (#973), the code is the user's own, or too many tries (ADR 0237).
  usernameNeeded: 'BB073',
  ownFriendCode: 'BB074',
  tooManyFriendTries: 'BB075',
  // Sharing with friends needs the consent first, and exceptions are for friends (ADR 0238).
  friendsConsentNeeded: 'BB077',
  notAFriend: 'BB078',
  // Postgres's own, for a row that is not there, such as an alternative deleted elsewhere.
  notFound: 'P0002',
  // Postgres's own, for a row that would repeat a unique value, such as a food's name.
  uniqueViolation: '23505',
} as const;

export type DbError = keyof typeof DB_ERRORS;

/** Whether a failed request was refused by the database with the given error. */
export function isDbError(error: unknown, name: DbError): boolean {
  return (error as { code?: unknown } | null)?.code === DB_ERRORS[name];
}

/**
 * The message for the first of `messages` whose error the database refused a request with, or
 * `fallback` for any other failure.
 */
export function dbErrorMessage(
  error: unknown,
  messages: [DbError, string][],
  fallback: string,
): string {
  return messages.find(([name]) => isDbError(error, name))?.[1] ?? fallback;
}

/** The reason an Edge Function gave for refusing, as it answers `{ error }`, if its answer has one. */
export function functionRefusal(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('error' in body)) return undefined;
  return typeof body.error === 'string' ? body.error : undefined;
}
