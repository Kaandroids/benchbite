import { act, renderHook } from '@/test/render';

import {
  isHealthConnected,
  setHealthConnected,
  setWriteSince,
  useHealthConnected,
  useMayWrite,
} from './connection';

jest.mock('expo-sqlite/kv-store', () => {
  const items = new Map<string, string>();
  return {
    Storage: {
      getItemSync: (key: string) => items.get(key) ?? null,
      setItemSync: (key: string, value: string) => void items.set(key, value),
      removeItemSync: (key: string) => void items.delete(key),
    },
  };
});

it('keeps whether the phone reads its health store', () => {
  expect(isHealthConnected()).toBe(false);

  setHealthConnected(true);
  expect(isHealthConnected()).toBe(true);

  setHealthConnected(false);
  expect(isHealthConnected()).toBe(false);
});

it('updates whoever shows it', async () => {
  const { result } = await renderHook(() => useHealthConnected());
  expect(result.current).toBe(false);

  await act(() => setHealthConnected(true));

  expect(result.current).toBe(true);
});

it('may write only while connected and saving workouts is on, kept up to date', async () => {
  setHealthConnected(false);
  setWriteSince(null);
  const { result } = await renderHook(() => useMayWrite());
  expect(result.current).toBe(false);

  await act(() => setWriteSince(new Date()));
  expect(result.current).toBe(false);

  await act(() => setHealthConnected(true));
  expect(result.current).toBe(true);

  await act(() => setWriteSince(null));
  expect(result.current).toBe(false);
});
