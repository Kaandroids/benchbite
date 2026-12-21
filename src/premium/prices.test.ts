import type { PurchasesOffering, PurchasesPackage } from 'react-native-purchases';

import { PLANNED_PRICES } from './planned-prices';
import { planPricesOf, pricesOf, trialStatusOf, type OfferState, type StoreOffer } from './prices';

const pack = (price: number, priceString: string, pricePerMonthString: string | null) =>
  ({ product: { price, priceString, pricePerMonthString } }) as unknown as PurchasesPackage;

const offering = (annual: PurchasesPackage | null, monthly: PurchasesPackage | null) =>
  ({ annual, monthly }) as unknown as PurchasesOffering;

describe('pricesOf', () => {
  it('reads the store prices of the yearly and monthly plans', () => {
    expect(
      pricesOf(offering(pack(79.99, '€79.99', '€6.67'), pack(8.99, '€8.99', '€8.99'))),
    ).toEqual({
      yearly: '€79.99',
      monthly: '€8.99',
      yearlyPerMonth: '€6.67',
      yearlySavePercent: 25,
    });
  });

  it('rounds the saving down, so that it never says more', () => {
    // 1 − 899 / (12 × 99.99) is 25.07 %.
    expect(pricesOf(offering(pack(899, '899 TL', null), pack(99.99, '99,99 TL', null)))).toEqual(
      expect.objectContaining({ yearlyPerMonth: '899 TL', yearlySavePercent: 25 }),
    );
  });

  it('gives nothing without both plans', () => {
    expect(pricesOf(null)).toBeNull();
    expect(pricesOf(offering(null, pack(8.99, '€8.99', null)))).toBeNull();
    expect(pricesOf(offering(pack(79.99, '€79.99', null), null))).toBeNull();
  });
});

describe('PLANNED_PRICES', () => {
  it('follow the rules the store prices are read by', () => {
    expect(
      pricesOf(offering(pack(79.99, '€79.99', '€6.67'), pack(8.99, '€8.99', '€8.99'))),
    ).toEqual(PLANNED_PRICES);
  });
});

describe('trialStatusOf', () => {
  const ready = (trialUsed: boolean | null): OfferState => ({
    status: 'ready',
    offer: { prices: PLANNED_PRICES, packages: {} as StoreOffer['packages'], trialUsed },
  });

  it('promises the trial only when neither the server nor the store says it was had', () => {
    expect(trialStatusOf(false, ready(false))).toBe('offered');
    expect(trialStatusOf(true, ready(false))).toBe('had');
    expect(trialStatusOf(false, ready(true))).toBe('usedInStore');
  });

  it('leaves the trial unknown while the store cannot tell', () => {
    expect(trialStatusOf(false, ready(null))).toBe('unknown');
    expect(trialStatusOf(false, { status: 'loading' })).toBe('unknown');
    expect(trialStatusOf(false, { status: 'error', retry: () => {} })).toBe('unknown');
  });

  it("goes by the server's record alone where purchases are off", () => {
    expect(trialStatusOf(false, { status: 'off' })).toBe('offered');
    expect(trialStatusOf(true, { status: 'off' })).toBe('had');
  });
});

describe('planPricesOf', () => {
  it("names the store's prices once read, else the planned ones", () => {
    const store = { ...PLANNED_PRICES, yearly: '$89.99' };
    const packages = {} as StoreOffer['packages'];
    expect(
      planPricesOf({ status: 'ready', offer: { prices: store, packages, trialUsed: false } }),
    ).toBe(store);
    expect(planPricesOf({ status: 'loading' })).toBe(PLANNED_PRICES);
    expect(planPricesOf({ status: 'off' })).toBe(PLANNED_PRICES);
  });
});
