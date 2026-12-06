jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));

type Native = { begin: jest.Mock; end: jest.Mock };

/** The module as loaded in a build with this native module, or none. */
function load(native: Native | null) {
  let loaded: typeof import('./index') | undefined;
  jest.isolateModules(() => {
    jest
      .mocked(jest.requireMock<typeof import('expo')>('expo').requireOptionalNativeModule)
      .mockReturnValue(native);
    loaded = jest.requireActual<typeof import('./index')>('./index');
  });
  return loaded!;
}

const native = (key: Promise<number>): Native => ({
  begin: jest.fn(() => key),
  end: jest.fn(() => Promise.resolve()),
});

it('holds time in the background until the work ended, and gives it back once', async () => {
  const module = native(Promise.resolve(7));
  const release = load(module).holdInBackground('Bite answers');

  expect(module.begin).toHaveBeenCalledWith('Bite answers');
  release();
  release();
  await Promise.resolve();
  await Promise.resolve();

  expect(module.end).toHaveBeenCalledTimes(1);
  expect(module.end).toHaveBeenCalledWith(7);
});

it('gives nothing back when iOS gave no time, or could not be asked', async () => {
  for (const key of [Promise.resolve(0), Promise.reject(new Error('no'))]) {
    const module = native(key);
    load(module).holdInBackground('Bite answers')();
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(module.end).not.toHaveBeenCalled();
  }
});

it('holds nothing in a build without the native module', () => {
  expect(() => load(null).holdInBackground('Bite answers')()).not.toThrow();
});
