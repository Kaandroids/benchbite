import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';
import { WEIGHT_UNIT_KEY } from '@/weight/weights';

import { useSetUnits, useUnits } from './units';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({
  useSession: jest.fn(),
  lastUser: () => 'user-1',
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue(sessionValue('user-1'));
});

describe('useUnits', () => {
  it('loads both units, and kilograms and centimetres without a profile', async () => {
    const maybeSingle = jest
      .fn()
      .mockResolvedValueOnce({ data: { weight_unit: 'lb', height_unit: 'ft' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ maybeSingle }) } as never);
    const first = await renderHook(() => useUnits());
    await waitFor(() => expect(first.result.current.data).toEqual({ weight: 'lb', height: 'ft' }));
    const second = await renderHook(() => useUnits());
    await waitFor(() => expect(second.result.current.data).toEqual({ weight: 'kg', height: 'cm' }));
  });
});

describe('useSetUnits', () => {
  it("changes both units, and every weight's unit at once", async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn(() => ({ eq }));
    jest.mocked(supabase.from).mockReturnValue({ update } as never);
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(WEIGHT_UNIT_KEY, 'kg');
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const { result } = await renderHook(() => useSetUnits(), { queryClient });

    await act(() => result.current.mutateAsync({ weight: 'lb', height: 'cm' }));

    expect(update).toHaveBeenCalledWith({ weight_unit: 'lb', height_unit: 'cm' });
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(queryClient.getQueryData(WEIGHT_UNIT_KEY)).toBe('lb');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: WEIGHT_UNIT_KEY });
  });
});
