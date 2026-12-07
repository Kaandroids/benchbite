import Purchases from 'react-native-purchases';

import { buy, identifyCustomer, purchasesKey, purchasesReady, restore } from './revenuecat';

jest.mock('expo-application', () => ({ applicationId: 'com.benchbite.app' }));

describe('purchasesKey', () => {
  it('takes the App Store key in the release build on iOS', () => {
    expect(purchasesKey('ios', 'com.benchbite.app', 'test_key')).toMatch(/^appl_/);
  });

  it('takes the Test Store key, if one is set, in a development build', () => {
    expect(purchasesKey('ios', 'com.benchbite.app.dev', 'test_key')).toBe('test_key');
    expect(purchasesKey('ios', 'com.benchbite.app.dev', undefined)).toBeUndefined();
    expect(purchasesKey('ios', 'com.benchbite.app.dev', '')).toBeUndefined();
  });

  it('has no key on Android yet', () => {
    expect(purchasesKey('android', 'com.benchbite.app', 'test_key')).toBeUndefined();
  });
});

describe('identifyCustomer', () => {
  beforeEach(() => jest.clearAllMocks());

  it('starts with the first user, then logs in only another', async () => {
    await identifyCustomer('user-1');
    await expect(purchasesReady()).resolves.toBeUndefined();
    expect(Purchases.configure).toHaveBeenCalledWith({
      apiKey: expect.stringMatching(/^appl_/),
      appUserID: 'user-1',
    });

    await identifyCustomer('user-1');
    expect(Purchases.logIn).not.toHaveBeenCalled();

    await identifyCustomer('user-2');
    expect(Purchases.logIn).toHaveBeenCalledWith('user-2');
    expect(Purchases.configure).toHaveBeenCalledTimes(1);
  });

  it('logs the user in again after logging in failed', async () => {
    jest.mocked(Purchases.logIn).mockRejectedValueOnce(new Error('offline'));
    await expect(identifyCustomer('user-3')).rejects.toThrow('offline');
    await identifyCustomer('user-3');
    expect(Purchases.logIn).toHaveBeenLastCalledWith('user-3');
    expect(Purchases.logIn).toHaveBeenCalledTimes(2);
    expect(Purchases.configure).not.toHaveBeenCalled();
  });

  it('ends with the user wanted last, when logins overlap', async () => {
    let finishFirst = () => {};
    jest.mocked(Purchases.logIn).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = () => resolve({ customerInfo: {} as never, created: false });
        }),
    );
    const first = identifyCustomer('user-4');
    // Logging in user-4 is under way when user-5 signs in.
    await new Promise(setImmediate);
    expect(Purchases.logIn).toHaveBeenCalledWith('user-4');
    const second = identifyCustomer('user-5');
    finishFirst();
    await Promise.all([first, second]);
    expect(jest.mocked(Purchases.logIn).mock.calls).toEqual([['user-4'], ['user-5']]);

    await identifyCustomer('user-5');
    expect(Purchases.logIn).toHaveBeenCalledTimes(2);
  });
});

describe('buy', () => {
  const pack = { identifier: '$rc_annual' } as never;
  const premium = (periodType: string) => ({
    customerInfo: {
      entitlements: {
        active: { premium: { periodType, expirationDate: '2026-12-14T10:00:00Z' } },
      },
    },
  });

  beforeEach(() => jest.clearAllMocks());

  it('buys as the signed-in user and gives the premium bought', async () => {
    jest.mocked(Purchases.purchasePackage).mockResolvedValueOnce(premium('TRIAL') as never);
    await expect(buy('user-6', pack)).resolves.toEqual({
      kind: 'bought',
      bought: { trial: true, until: new Date('2026-12-14T10:00:00Z') },
    });
    expect(Purchases.logIn).toHaveBeenCalledWith('user-6');
    expect(Purchases.purchasePackage).toHaveBeenCalledWith(pack);
  });

  it('tells a purchase the user left, one waiting for approval and one that failed', async () => {
    jest
      .mocked(Purchases.purchasePackage)
      .mockRejectedValueOnce({ code: '1', userCancelled: true });
    await expect(buy('user-6', pack)).resolves.toEqual({ kind: 'cancelled' });
    jest.mocked(Purchases.purchasePackage).mockRejectedValueOnce({ code: '20' });
    await expect(buy('user-6', pack)).resolves.toEqual({ kind: 'pending' });
    // Accepted by the store without premium yet.
    jest
      .mocked(Purchases.purchasePackage)
      .mockResolvedValueOnce({ customerInfo: { entitlements: { active: {} } } } as never);
    await expect(buy('user-6', pack)).resolves.toEqual({ kind: 'pending' });
    const error = { code: '2', message: 'The store had a problem' };
    jest.mocked(Purchases.purchasePackage).mockRejectedValueOnce(error);
    await expect(buy('user-6', pack)).resolves.toEqual({ kind: 'failed', error });
  });

  it('never buys while RevenueCat cannot be set to the user', async () => {
    jest.mocked(Purchases.logIn).mockRejectedValueOnce(new Error('offline'));
    await expect(buy('user-7', pack)).resolves.toEqual({
      kind: 'failed',
      error: new Error('offline'),
    });
    expect(Purchases.purchasePackage).not.toHaveBeenCalled();
  });
});

describe('restore', () => {
  it('restores to the signed-in user and gives the premium found, if any', async () => {
    jest.mocked(Purchases.restorePurchases).mockResolvedValueOnce({
      entitlements: { active: { premium: { periodType: 'NORMAL', expirationDate: null } } },
    } as never);
    await expect(restore('user-8')).resolves.toEqual({ trial: false, until: null });
    expect(Purchases.logIn).toHaveBeenLastCalledWith('user-8');
    jest
      .mocked(Purchases.restorePurchases)
      .mockResolvedValueOnce({ entitlements: { active: {} } } as never);
    await expect(restore('user-8')).resolves.toBeNull();
  });
});
