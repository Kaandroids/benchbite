import { applicationId } from 'expo-application';
import { Platform } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';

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
let wantedUser = '';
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
    if (user === configuredUser) return;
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

/** Makes `userId` RevenueCat's customer, or throws: nothing is bought or restored for another. */
async function asCustomer(userId: string) {
  await identifyCustomer(userId);
  if (configuredUser !== userId) throw new Error('RevenueCat is not set to the signed-in user');
}

/** The entitlement the store products give, as RevenueCat's project names it (ADR 0200). */
const ENTITLEMENT = 'premium';

/** Premium as the store just gave it: in its trial or not, until when. */
export type Bought = { trial: boolean; until: Date | null };

/** The premium a customer has now, from RevenueCat's view of them; null without it. */
function boughtOf(info: CustomerInfo): Bought | null {
  const entitlement = info.entitlements.active[ENTITLEMENT];
  if (!entitlement) return null;
  return {
    trial: entitlement.periodType === 'TRIAL',
    until: entitlement.expirationDate ? new Date(entitlement.expirationDate) : null,
  };
}

/** How a purchase ended: bought, left by the user, waiting for someone's approval, or failed. */
export type PurchaseOutcome =
  | { kind: 'bought'; bought: Bought }
  | { kind: 'cancelled' }
  | { kind: 'pending' }
  | { kind: 'failed'; error: unknown };

function errorCode(error: unknown): string | undefined {
  return isObject(error) && typeof error.code === 'string' ? error.code : undefined;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Buys `pack` for `userId`, who is made RevenueCat's customer first, so that the webhook gives the
 * plan to their account (ADR 0200). A purchase the store accepted without premium yet, as one
 * still to be approved, counts as pending.
 */
export async function buy(userId: string, pack: PurchasesPackage): Promise<PurchaseOutcome> {
  try {
    await asCustomer(userId);
    const { customerInfo } = await Purchases.purchasePackage(pack);
    const bought = boughtOf(customerInfo);
    return bought ? { kind: 'bought', bought } : { kind: 'pending' };
  } catch (error) {
    const code = errorCode(error);
    if (
      code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR ||
      (isObject(error) && error.userCancelled === true)
    ) {
      return { kind: 'cancelled' };
    }
    if (code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { kind: 'pending' };
    return { kind: 'failed', error };
  }
}

/**
 * Restores the store's purchases to `userId`: a subscription another account had moves to this
 * one (ADR 0203). The premium it gives, or null for none; throws when the store cannot be asked.
 */
export async function restore(userId: string): Promise<Bought | null> {
  await asCustomer(userId);
  return boughtOf(await Purchases.restorePurchases());
}
