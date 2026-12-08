import { supabase } from '@/lib/supabase';
import { renderHook, waitFor } from '@/test/render';

import { useMaxHeartRate } from './max-heart-rate';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

it('reads the highest heart rate from the database', async () => {
  const maybeSingle = jest
    .fn()
    .mockResolvedValue({ data: { bpm: 187, measured: false }, error: null });
  jest.mocked(supabase.rpc).mockReturnValue({ maybeSingle } as never);

  const { result } = await renderHook(() => useMaxHeartRate());

  await waitFor(() => expect(result.current.data).toEqual({ bpm: 187, measured: false }));
  expect(supabase.rpc).toHaveBeenCalledWith('max_heart_rate');
});
