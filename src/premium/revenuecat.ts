import { applicationId } from 'expo-application';
import { Platform } from 'react-native';
import Purchases from 'react-native-purchases';

/**
 * RevenueCat's public key of the App Store app, which is not a secret: it only reads what the store
 * offers and starts purchases (ADR 0201).
 */
const APP_STORE_KEY = 'appl_ZWuhEbKauUXTcicdjQYTtyugPaz';

/** The release build's bundle id, the one app RevenueCat knows in the App Store. */
const RELEASE_ID = 'com.benchbite.app';

/**
 * The key the purchases run with: the App Store's in the release build on iOS; in a development
 * build the Test Store's from `.env.local`, if one is set, as RevenueCat does not know the
 * development build's bundle id. None on Android until Google Play is set up, and none in the
 * tests: the purchases are then off, and the plans show the planned prices.
 */
export function purchasesKey(
  os: string = Platform.OS,
  appId: string | null = applicationId,
  // Read only in development, so that the key is left out of a release build's bundle, where
  // anyone could read it and buy premium for free in the Test Store.
  testStoreKey: string | undefined = __DEV__
    ? process.env.EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY
    : undefined,
): string | undefined {
  if (os !== 'ios') return undefined;
  return appId === RELEASE_ID ? APP_STORE_KEY : testStoreKey || undefined;
}

/** The user RevenueCat's customer was made last, and the one it should be. */
let configuredUser: string | null = null;
let wantedUser: string | null = null;
/** Identifications run one after another, so that the last user wanted is the last made. */
let queue = Promise.resolve();
let markConfigured: () => void;
const configured = new Promise<void>((resolve) => {
  markConfigured = resolve;
});

/**
 * Makes `userId`, the signed-in user's id, RevenueCat's customer: the webhook knows the account of
 * a purchase by it (ADR 0200). The first call starts the purchases; a later one with another id,
 * after signing in or out, logs that user in, and RevenueCat's own anonymous ids are never used.
 * Calls run in turn, each for the user wanted last; one that failed is made again by the next
 * call, even with the same id. Does nothing without a key.
 */
export function identifyCustomer(userId: string): Promise<void> {
  const apiKey = purchasesKey();
  if (!apiKey) return Promise.resolve();
  wantedUser = userId;
  const run = queue.then(async () => {
    const user = wantedUser;
    if (user === null || user === configuredUser) return;
    if (configuredUser === null) {
      Purchases.configure({ apiKey, appUserID: user });
      configuredUser = user;
      markConfigured();
      return;
    }
    await Purchases.logIn(user);
    configuredUser = user;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Resolves once the purchases have started; never without a key. */
export const purchasesReady = () => configured;
