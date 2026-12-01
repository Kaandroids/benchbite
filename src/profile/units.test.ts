import { supabase } from '@/lib/supabase';
import { lastUser, useSession } from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import { useSetUnits, useUnits, useWeightUnit } from './units';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({
  useSession: jest.fn(),
  lastUser: jest.fn(),
}));

const maybeSingle = jest.fn();
const select = jest.fn(() => ({ maybeSingle }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue(sessionValue('user-1'));
  jest.mocked(lastUser).mockReturnValue('user-1');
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

  it('keeps no unit of another user', async () => {
    maybeSingle.mockResolvedValue({ data: { weight_unit: 'lb', height_unit: 'cm' }, error: null });
    const read = await renderHook(() => useWeightUnit());
    await waitFor(() => expect(read.result.current.data).toBe('lb'));

    jest.mocked(lastUser).mockReturnValue('user-2');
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
