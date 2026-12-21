describe('CANCEL_NOTE', () => {
  const noteOn = (os: 'ios' | 'android') => {
    let note = '';
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({ Platform: { OS: os } }));
      note = jest.requireActual<typeof import('./store')>('./store').CANCEL_NOTE;
    });
    return note;
  };

  it('names each store as a sentence names it', () => {
    expect(noteOn('ios')).toBe('premium.cancel.apple');
    expect(noteOn('android')).toBe('premium.cancel.google');
  });
});
