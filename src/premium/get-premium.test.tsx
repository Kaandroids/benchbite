import { router } from 'expo-router';
import Purchases from 'react-native-purchases';

import { fireEvent, render, screen, waitFor } from '@/test/render';

import { GetPremiumFooter, RestoreLink } from './get-premium';
import type { FreeSummary } from './plan';
import { restore } from './revenuecat';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({
  useUserId: () => 'guest-1',
  useIsAccount: () => false,
}));
jest.mock('./revenuecat', () => ({
  purchasesKey: () => 'appl_test',
  purchasesReady: () => Promise.resolve(),
  restore: jest.fn(),
}));

const pack = (identifier: string, price: number, priceString: string, perMonth: string) => ({
  identifier,
  product: { identifier, price, priceString, pricePerMonthString: perMonth },
});

const FREE: FreeSummary = {
  plan: 'free',
  accountRequired: false,
  hadTrial: false,
  photos: { perWeek: 2, left: 2, resetsAt: new Date(2026, 11, 28) },
};

/** The store's answer on the trial, the same for both plans. */
const eligibility = (status: number) =>
  ({
    test_yearly: { status, description: '' },
    test_monthly: { status, description: '' },
  }) as never;

const { INTRO_ELIGIBILITY_STATUS_ELIGIBLE: ELIGIBLE, INTRO_ELIGIBILITY_STATUS_INELIGIBLE: USED } =
  Purchases.INTRO_ELIGIBILITY_STATUS;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(Purchases.getOfferings).mockResolvedValue({
    all: {},
    current: {
      annual: pack('test_yearly', 89.99, '$89.99', '$7.50'),
      monthly: pack('test_monthly', 9.99, '$9.99', '$9.99'),
    },
  } as never);
});

describe('RestoreLink', () => {
  it('asks a guest for an account before restoring', async () => {
    await render(<RestoreLink />);
    await fireEvent.press(screen.getByRole('button', { name: 'Restore purchases' }));
    expect(screen.getByText('First, keep your progress safe')).toBeOnTheScreen();
    expect(restore).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/account/create'));
  });
});

describe('GetPremiumFooter', () => {
  it('offers the trial the store would give, naming the yearly price billed first', async () => {
    jest
      .mocked(Purchases.checkTrialOrIntroductoryPriceEligibility)
      .mockResolvedValue(eligibility(ELIGIBLE));
    await render(<GetPremiumFooter free={FREE} />);
    expect(
      await screen.findByText(
        'Then $89.99 a year ($7.50 a month). Cancel in the App Store at least a day before it renews.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try 7 days free' })).toBeOnTheScreen();
  });

  it('offers no trial the store says its account had', async () => {
    jest
      .mocked(Purchases.checkTrialOrIntroductoryPriceEligibility)
      .mockResolvedValue(eligibility(USED));
    await render(<GetPremiumFooter free={FREE} />);
    expect(
      await screen.findByText(
        'From $89.99 a year ($7.50 a month). Cancel in the App Store at least a day before it renews.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Get premium' })).toBeOnTheScreen();
  });

  it('promises no trial when the store cannot tell, and says the store shows it', async () => {
    jest
      .mocked(Purchases.checkTrialOrIntroductoryPriceEligibility)
      .mockRejectedValue(new Error('offline'));
    await render(<GetPremiumFooter free={FREE} />);
    expect(
      await screen.findByText(
        'From $89.99 a year ($7.50 a month). The store shows whether a free week applies.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Get premium' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try 7 days free' })).toBeNull();
  });
});
