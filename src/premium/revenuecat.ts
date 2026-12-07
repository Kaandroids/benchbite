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

let configuredUser: string | null = null;
let markConfigured: () => void;
const configured = new Promise<void>((resolve) => {
  markConfigured = resolve;
});

/**
 * Makes `userId`, the signed-in user's id, RevenueCat's customer: the webhook knows the account of
 * a purchase by it (ADR 0200). The first call starts the purchases; a later one with another id,
 * after signing in or out, logs that user in, and RevenueCat's own anonymous ids are never used.
 * Does nothing without a key.
 */
export async function identifyCustomer(userId: string): Promise<void> {
  const apiKey = purchasesKey();
  if (!apiKey || userId === configuredUser) return;
  if (configuredUser === null) {
    configuredUser = userId;
    Purchases.configure({ apiKey, appUserID: userId });
    markConfigured();
    return;
  }
  await Purchases.logIn(userId);
  configuredUser = userId;
}

/** Resolves once the purchases have started; never without a key. */
export const purchasesReady = () => configured;
