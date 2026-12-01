import { Storage } from 'expo-sqlite/kv-store';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import { forgetUnitsOnDevice, useSetUnits, useUnits, useWeightUnit } from './units';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({ useSession: jest.fn() }));

const maybeSingle = jest.fn();
const select = jest.fn(() => ({ maybeSingle }));

beforeEach(() => {
  jest.clearAllMocks();
  Storage.clearSync();
  jest.mocked(useSession).mockReturnValue(sessionValue('user-1'));
  jest.mocked(supabase.from).mockReturnValue({ select } as never);
});

describe('useUnits', () => {
  it('loads both units, and kilograms and centimetres without a profile', async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: { weight_unit: 'lb', height_unit: 'ft' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const first = await renderHook(() => useUnits());
    await waitFor(() => expect(first.result.current.data).toEqual({ weight: 'lb', height: 'ft' }));
    expect(supabase.from).toHaveBeenCalledWith('profiles');
    const second = await renderHook(() => useUnits());
    await waitFor(() => expect(second.result.current.data).toEqual({ weight: 'kg', height: 'cm' }));
  });
});

describe('useWeightUnit', () => {
  it('is the unit of weight of the units', async () => {
    maybeSingle.mockResolvedValue({ data: { weight_unit: 'lb', height_unit: 'cm' }, error: null });
    const { result } = await renderHook(() => useWeightUnit());
    await waitFor(() => expect(result.current.data).toBe('lb'));
  });

  it('is the unit kept on the device until the profile is read, as offline', async () => {
    maybeSingle.mockResolvedValue({ data: { weight_unit: 'lb', height_unit: 'cm' }, error: null });
    const read = await renderHook(() => useWeightUnit());
    await waitFor(() => expect(read.result.current.data).toBe('lb'));

    // A new start, offline: the profile is never read.
    maybeSingle.mockReturnValue(new Promise(() => {}));
    const offline = await renderHook(() => useWeightUnit());
    expect(offline.result.current.data).toBe('lb');
  });

  it('keeps the units chosen, not those of a read the change cancelled', async () => {
    let answer: (value: unknown) => void = () => {};
    maybeSingle.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const queryClient = createTestQueryClient();
    await renderHook(() => useWeightUnit(), { queryClient });
    const eq = jest.fn().mockResolvedValue({ error: null });
    jest.mocked(supabase.from).mockReturnValue({ select, update: () => ({ eq }) } as never);
    maybeSingle.mockReturnValue(new Promise(() => {}));
    const { result } = await renderHook(() => useSetUnits(), { queryClient });
    // Not awaited to its end: its read again never answers, offline.
    await act(async () => result.current.mutate({ weight: 'lb', height: 'ft' }));
    await waitFor(() => expect(eq).toHaveBeenCalled());
    // The read from before the change answers late, with the units from before.
    await act(async () => answer({ data: { weight_unit: 'kg', height_unit: 'cm' }, error: null }));

    const offline = await renderHook(() => useUnits());
    expect(offline.result.current.data).toEqual({ weight: 'lb', height: 'ft' });
  });

  it('keeps no unit once another user signs in', async () => {
    maybeSingle.mockResolvedValue({ data: { weight_unit: 'lb', height_unit: 'cm' }, error: null });
    const read = await renderHook(() => useWeightUnit());
    await waitFor(() => expect(read.result.current.data).toBe('lb'));

    forgetUnitsOnDevice();
    maybeSingle.mockReturnValue(new Promise(() => {}));
    const other = await renderHook(() => useWeightUnit());
    expect(other.result.current.data).toBeUndefined();
  });
});

describe('useSetUnits', () => {
  it('changes both units, and every weight shows the new one at once, offline too', async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn(() => ({ eq }));
    jest.mocked(supabase.from).mockReturnValue({ update } as never);
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const { result } = await renderHook(() => useSetUnits(), { queryClient });

    await act(() => result.current.mutateAsync({ weight: 'lb', height: 'cm' }));

    expect(update).toHaveBeenCalledWith({ weight_unit: 'lb', height_unit: 'cm' });
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['profile', 'units'] });
    // Kept on the device, for a start without the profile.
    jest.mocked(supabase.from).mockReturnValue({ select } as never);
    maybeSingle.mockReturnValue(new Promise(() => {}));
    const offline = await renderHook(() => useWeightUnit());
    expect(offline.result.current.data).toBe('lb');
  });
});
