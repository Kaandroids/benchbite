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
  /** Whether the store says its account, as the Apple ID, has had the trial (ADR 0203). */
  trialUsed: boolean;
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
 * Whether the store says the trial of any of `productIds` was had. An answer the store cannot give
 * leaves it to the server's own record, as the store then decides at the purchase.
 */
async function trialUsedOf(productIds: string[]): Promise<boolean> {
  try {
    const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
    return Object.values(eligibility).some(
      ({ status }) =>
        status === Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_INELIGIBLE,
    );
  } catch {
    return false;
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
    // A store's prices do not change while the app is open.
    staleTime: Infinity,
  });
  if (!available) return { status: 'off' };
  if (query.data) return { status: 'ready', offer: query.data };
  if (query.isError) return { status: 'error', retry: () => void query.refetch() };
  return { status: 'loading' };
}

/**
 * The prices to name where the plans are only mentioned: the store's once read, else the planned
 * ones.
 */
export function usePlanPrices(): PlanPrices {
  const state = useStoreOffer();
  return state.status === 'ready' ? state.offer.prices : PLANNED_PRICES;
}
