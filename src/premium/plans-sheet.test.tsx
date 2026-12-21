import { Alert, Linking } from 'react-native';
import Purchases from 'react-native-purchases';

import { openChat } from '@/coach/bite-route';
import { reportError } from '@/lib/reporting';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@/test/render';

import { PlansSheet } from './plans-sheet';
import { useRestore } from './purchases';
import { reloadAfterStoreChange } from './reload';
import { buy, restore } from './revenuecat';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/reporting', () => ({ reportError: jest.fn() }));
jest.mock('@/coach/bite-route', () => ({ openChat: jest.fn() }));
jest.mock('@/providers/session-provider', () => ({ useUserId: () => 'user-1' }));
jest.mock('./revenuecat', () => ({
  purchasesKey: () => 'appl_test',
  purchasesReady: () => Promise.resolve(),
  buy: jest.fn(),
  restore: jest.fn(),
}));
jest.mock('./reload', () => ({ reloadAfterStoreChange: jest.fn() }));

const pack = (identifier: string, price: number, priceString: string, perMonth: string) => ({
  identifier,
  product: { identifier, price, priceString, pricePerMonthString: perMonth },
});
const YEARLY = pack('test_yearly', 89.99, '$89.99', '$7.50');
const MONTHLY = pack('test_monthly', 9.99, '$9.99', '$9.99');

function offering() {
  jest
    .mocked(Purchases.getOfferings)
    .mockResolvedValue({ all: {}, current: { annual: YEARLY, monthly: MONTHLY } } as never);
}

const { INTRO_ELIGIBILITY_STATUS_UNKNOWN: UNKNOWN, INTRO_ELIGIBILITY_STATUS_ELIGIBLE: ELIGIBLE } =
  Purchases.INTRO_ELIGIBILITY_STATUS;

/** The store's answer on the trial, the same for both plans. */
const eligibility = (status: number) =>
  ({
    test_yearly: { status, description: '' },
    test_monthly: { status, description: '' },
  }) as never;

const onClose = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  offering();
  jest
    .mocked(Purchases.checkTrialOrIntroductoryPriceEligibility)
    .mockResolvedValue(eligibility(ELIGIBLE));
});

async function open(props: Partial<Parameters<typeof PlansSheet>[0]> = {}) {
  await render(<PlansSheet hadTrial={false} onClose={onClose} {...props} />);
  await screen.findByText('$89.99');
}

describe('PlansSheet', () => {
  it("buys the chosen plan at the store's price, then welcomes the user to premium", async () => {
    jest.mocked(buy).mockResolvedValue({
      kind: 'bought',
      bought: { trial: true, until: new Date(2026, 11, 14) },
    });
    await open();
    expect(screen.getByText(/After 7 days, \$89\.99 a year/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: /Monthly/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Start 7 days free' }));

    expect(buy).toHaveBeenCalledWith('user-1', MONTHLY);
    expect(await screen.findByText('Welcome to premium')).toBeOnTheScreen();
    expect(reloadAfterStoreChange).toHaveBeenCalled();
    expect(
      screen.getByText(
        'Your free week runs until December 14. Then $9.99 a month, unless you cancel before.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Say hi to Bite' }));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(openChat).toHaveBeenCalled());
  });

  it('closes after a change of plan, without the welcome', async () => {
    jest.mocked(buy).mockResolvedValue({ kind: 'bought', bought: { trial: false, until: null } });
    await open({ hadTrial: true, changing: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Get premium' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByText('Welcome to premium')).toBeNull();
  });

  it('says a purchase failed and charged nothing, and says nothing when the user left it', async () => {
    jest.mocked(buy).mockResolvedValueOnce({ kind: 'failed', error: new Error('store') });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Start 7 days free' }));
    expect(
      await screen.findByText(/check your payment details in the App Store\.$/),
    ).toBeOnTheScreen();

    jest.mocked(buy).mockResolvedValueOnce({ kind: 'cancelled' });
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/nothing was charged/)).toBeNull());
    expect(screen.getByRole('button', { name: 'Start 7 days free' })).toBeOnTheScreen();
  });

  it('says a purchase waits for approval', async () => {
    jest.mocked(buy).mockResolvedValue({ kind: 'pending' });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Start 7 days free' }));
    expect(await screen.findByText('Waiting for approval')).toBeOnTheScreen();
    expect(screen.getByText(/^The App Store is waiting for the purchase/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the plans and the sheet while the store confirms', async () => {
    jest.mocked(buy).mockReturnValue(new Promise(() => {}));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Start 7 days free' }));
    expect(await screen.findByText('Confirm in the App Store')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: /Monthly/ })).toBeDisabled();
  });

  it("sells nothing when the store's prices cannot be read, and reads them again", async () => {
    jest.mocked(Purchases.getOfferings).mockRejectedValueOnce(new Error('offline'));
    await render(<PlansSheet hadTrial={false} onClose={onClose} />);
    expect(
      await screen.findByText(
        "The prices couldn't be read from the App Store. Check your connection and try again.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('€79.99')).toBeNull();
    // Nor is a trial promised that the store could not be asked about.
    expect(screen.getByRole('button', { name: 'Get premium' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('$89.99')).toBeOnTheScreen();
  });

  it('offers no trial the store says its account had', async () => {
    jest
      .mocked(Purchases.checkTrialOrIntroductoryPriceEligibility)
      .mockResolvedValue(
        eligibility(Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_INELIGIBLE),
      );
    await open();
    expect(screen.getByText('Pick a plan')).toBeOnTheScreen();
    expect(screen.getByText(/has had the free week, so premium starts today/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Get premium' })).toBeOnTheScreen();
    expect(screen.queryByText(/Nothing due today/)).toBeNull();
  });

  it.each([
    ['cannot be asked', () => Promise.reject(new Error('offline'))],
    ['does not know', () => Promise.resolve(eligibility(UNKNOWN))],
  ])('promises no trial when the store %s whether its account had it', async (_, answer) => {
    jest.mocked(Purchases.checkTrialOrIntroductoryPriceEligibility).mockImplementation(answer);
    await open();
    expect(screen.getByText('Pick a plan')).toBeOnTheScreen();
    expect(
      screen.getByText('The store shows whether a free week applies when you confirm.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Get premium' })).toBeOnTheScreen();
    expect(screen.queryByText(/Nothing due today/)).toBeNull();
    expect(screen.getByText(/^\$89\.99 a year, renewing each year/)).toBeOnTheScreen();
  });

  it('asks the store again about the trial it could not tell about', async () => {
    jest
      .mocked(Purchases.checkTrialOrIntroductoryPriceEligibility)
      .mockRejectedValueOnce(new Error('offline'));
    await open();
    expect(screen.getByRole('button', { name: 'Get premium' })).toBeOnTheScreen();

    // Opened again, under a new key, with the offer the app keeps while the sheet is closed.
    await screen.rerender(<PlansSheet key="again" hadTrial={false} onClose={onClose} />);
    expect(await screen.findByRole('button', { name: 'Start 7 days free' })).toBeOnTheScreen();
  });

  it('restores a purchase, and opens the terms of use', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.mocked(restore).mockResolvedValueOnce({ trial: false, until: null });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Restore purchases' }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Premium is back',
        'Your subscription from the App Store is on this account again.',
      ),
    );
    expect(onClose).toHaveBeenCalled();
    // The plan moves to this account through the webhook, which takes a while.
    expect(reloadAfterStoreChange).toHaveBeenCalled();

    jest.mocked(restore).mockResolvedValueOnce(null);
    await fireEvent.press(screen.getByRole('button', { name: 'Restore purchases' }));
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith('Nothing to restore', expect.any(String)),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Terms of use' }));
    expect(openURL).toHaveBeenCalledWith('https://benchbite.com/terms');
  });

  it('restores once for a quick second tap', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    let finish = (_: null) => {};
    jest.mocked(restore).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { result } = await renderHook(() => useRestore());
    // Both taps in one go, before React renders again.
    await act(async () => {
      void result.current();
      void result.current();
      finish(null);
    });
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('says a restore failed, and reports why', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    jest.mocked(restore).mockRejectedValueOnce(new Error('offline'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Restore purchases' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't restore", expect.any(String)));
    expect(reportError).toHaveBeenCalledWith('Restoring purchases failed', new Error('offline'));
  });
});
