import type { PlanPrices } from './prices';

/**
 * The prices set in App Store Connect for Germany, which the previews show, and the plans until the
 * store's are read (ADR 0201).
 */
export const PLANNED_PRICES: PlanPrices = {
  yearly: '€79.99',
  monthly: '€8.99',
  yearlyPerMonth: '€6.67',
  yearlySavePercent: 25,
};
