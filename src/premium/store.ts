import { Platform } from 'react-native';

/** The store the app comes from, which bills the subscription. */
export const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

/** Which store's wording a text takes: each names its store in a sentence of its own. */
const STORE_WORDING = Platform.OS === 'ios' ? 'apple' : 'google';

/** The key of a text written for each store, as `premium.cancel.apple` and `.google`. */
function byStore<Key extends string>(key: Key) {
  return `${key}.${STORE_WORDING}` as const;
}

/**
 * The texts that name the store, each as the store reads in a sentence: "in the App Store", "on
 * Google Play".
 */
export const STORE_TEXTS = {
  /** When and where to cancel. */
  cancel: byStore('premium.cancel'),
  confirming: byStore('premium.plans.confirming'),
  failed: byStore('premium.plans.failed'),
  noPrices: byStore('premium.plans.noPrices'),
  pending: byStore('premium.pending.body'),
  restored: byStore('premium.restored.message'),
  /** That nothing was found to restore, named as the store names its accounts. */
  nothingFound: byStore('premium.restored.none'),
  /** That the store's account had the trial, named as the store names its accounts. */
  trialUsed: byStore('premium.plans.trialUsed'),
};

/** Where the user manages and cancels their subscriptions, in their phone's store. */
export const SUBSCRIPTIONS_URL =
  Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions';
