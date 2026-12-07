import Purchases from 'react-native-purchases';

import { identifyCustomer, purchasesKey, purchasesReady } from './revenuecat';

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
});
