import { useQuery } from '@tanstack/react-query';
import Purchases, { type PurchasesOffering, type PurchasesPackage } from 'react-native-purchases';

import { purchasesKey, purchasesReady } from './revenuecat';
import { PLANNED_PRICES } from './planned-prices';

/** How a plan is billed, as `billing_period` in the database has it. */
export type Billing = 'yearly' | 'monthly';

/** A plan's prices as the store gives them, each already formatted in the user's currency. */
export type PlanPrices = {
  yearly: string;
  monthly: string;
  /** The yearly price divided by twelve. */
  yearlyPerMonth: string;
  /** How much less the yearly plan costs than twelve months, in whole percent. */
  yearlySavePercent: number;
};

/**
 * The prices of the offering's yearly and monthly packages; null without both. The saving is
 * rounded down, so that it never says more than the user saves.
 */
export function pricesOf(offering: PurchasesOffering | null): PlanPrices | null {
  const yearly = offering?.annual?.product;
  const monthly = offering?.monthly?.product;
  if (!yearly || !monthly || monthly.price <= 0) return null;
  return {
    yearly: yearly.priceString,
    monthly: monthly.priceString,
    yearlyPerMonth: yearly.pricePerMonthString ?? yearly.priceString,
    yearlySavePercent: Math.max(0, Math.floor((1 - yearly.price / (12 * monthly.price)) * 100)),
  };
}

/** The plans as the store offers them: their prices, and the packages to buy each one. */
export type StoreOffer = {
  prices: PlanPrices;
  packages: Record<Billing, PurchasesPackage>;
  /**
   * Whether the store says its account, as the Apple ID, has had the trial (ADR 0203); null when
   * the store cannot tell (ADR 0233).
   */
  trialUsed: boolean | null;
};

/** What the store offers, as the plans sheet shows it. */
export type OfferState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; offer: StoreOffer };

/** The query key of the store's offer, read again after a purchase changes the trial's use. */
export const STORE_OFFER_KEY = ['store-offer'];

/**
 * Whether the store says the trial of any of `productIds` was had: true when it was, false when the
 * store says a trial is still given, and null when it cannot tell, as when it cannot be asked or
 * answers that it does not know (ADR 0233).
 */
async function trialUsedOf(productIds: string[]): Promise<boolean | null> {
  const { INTRO_ELIGIBILITY_STATUS_ELIGIBLE, INTRO_ELIGIBILITY_STATUS_INELIGIBLE } =
    Purchases.INTRO_ELIGIBILITY_STATUS;
  try {
    const statuses = Object.values(
      await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds),
    ).map(({ status }) => status);
    if (statuses.includes(INTRO_ELIGIBILITY_STATUS_INELIGIBLE)) return true;
    if (statuses.includes(INTRO_ELIGIBILITY_STATUS_ELIGIBLE)) return false;
    return null;
  } catch {
    return null;
  }
}

/**
 * Where the free trial stands for a user, by the server's record and the store's answer:
 * - `offered`: neither has had it, so it is promised;
 * - `had`: the server's record says the user had it, or the trial is not offered here at all;
 * - `usedInStore`: the store says its account had it;
 * - `unknown`: the store cannot tell yet or at all, so it is not promised, nor ruled out, as the
 *   store's own sheet shows it at the purchase (ADR 0233).
 */
export type TrialStatus = 'offered' | 'had' | 'usedInStore' | 'unknown';

/**
 * The trial's status for a user who `hadTrial` by the server's record, once the store's `offer` is
 * read. Where purchases are off, nothing is bought, so the server's record stands alone.
 */
export function trialStatusOf(hadTrial: boolean, offer: OfferState): TrialStatus {
  if (hadTrial) return 'had';
  switch (offer.status) {
    case 'off':
      return 'offered';
    case 'ready':
      if (offer.offer.trialUsed === null) return 'unknown';
      return offer.offer.trialUsed ? 'usedInStore' : 'offered';
    default:
      return 'unknown';
  }
}

async function readOffer(): Promise<StoreOffer> {
  await purchasesReady();
  const { current } = await Purchases.getOfferings();
  const prices = pricesOf(current);
  if (!prices || !current?.annual || !current.monthly) {
    throw new Error('The current offering has no yearly and monthly plan');
  }
  const packages = { yearly: current.annual, monthly: current.monthly };
  return {
    prices,
    packages,
    trialUsed: await trialUsedOf([
      packages.yearly.product.identifier,
      packages.monthly.product.identifier,
    ]),
  };
}

/**
 * The plans as the user's store offers them, in its currency (ADR 0201): off where the purchases
 * are, as on Android for now, and an error, never the planned prices, when the store cannot be
 * read, so that nothing is sold at a price the store did not give (ADR 0203).
 */
export function useStoreOffer(): OfferState {
  const available = purchasesKey() !== undefined;
  const query = useQuery({
    queryKey: STORE_OFFER_KEY,
    queryFn: readOffer,
    enabled: available,
    // A store's prices do not change while the app is open; an answer on the trial it could not
    // give is asked again when the offer is next shown.
    staleTime: (query) => (query.state.data?.trialUsed === null ? 0 : Infinity),
  });
  if (!available) return { status: 'off' };
  if (query.data) return { status: 'ready', offer: query.data };
  if (query.isError) return { status: 'error', retry: () => void query.refetch() };
  return { status: 'loading' };
}

/**
 * The prices to name, as the store's offer stands: the store's once read, else the planned ones.
 * Nothing is bought at the planned ones, as buying needs the store's offer (ADR 0203).
 */
export function planPricesOf(offer: OfferState): PlanPrices {
  return offer.status === 'ready' ? offer.offer.prices : PLANNED_PRICES;
}
