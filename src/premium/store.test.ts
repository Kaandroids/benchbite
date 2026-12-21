import type { STORE_TEXTS as StoreTexts } from './store';

describe('STORE_TEXTS', () => {
  const textsOn = (os: 'ios' | 'android') => {
    let texts!: typeof StoreTexts;
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({ Platform: { OS: os } }));
      texts = jest.requireActual<typeof import('./store')>('./store').STORE_TEXTS;
    });
    return texts;
  };

  it('names each store as a sentence names it', () => {
    expect(textsOn('ios')).toMatchObject({
      cancel: 'premium.cancel.apple',
      confirming: 'premium.plans.confirming.apple',
      restored: 'premium.restored.message.apple',
      nothingFound: 'premium.restored.none.apple',
    });
    expect(textsOn('android')).toMatchObject({
      cancel: 'premium.cancel.google',
      pending: 'premium.pending.body.google',
      noPrices: 'premium.plans.noPrices.google',
      trialUsed: 'premium.plans.trialUsed.google',
    });
  });
});
