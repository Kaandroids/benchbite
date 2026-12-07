import { useQuery } from '@tanstack/react-query';
import Purchases, { type PurchasesOffering } from 'react-native-purchases';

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

const STORE_PRICES_KEY = ['store-prices'];

/**
 * The prices the plans are offered at, in the user's store and currency (ADR 0201). The planned
 * prices stand in while the store's are read, when they cannot be, and where the purchases are
 * off.
 */
export function usePlanPrices(): PlanPrices {
  const available = purchasesKey() !== undefined;
  const { data } = useQuery({
    queryKey: STORE_PRICES_KEY,
    queryFn: async () => {
      await purchasesReady();
      const offerings = await Purchases.getOfferings();
      return pricesOf(offerings.current);
    },
    enabled: available,
    // A store's prices do not change while the app is open.
    staleTime: Infinity,
  });
  return data ?? PLANNED_PRICES;
}
