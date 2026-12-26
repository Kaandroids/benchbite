import { supabase } from '@/lib/supabase';
import { act, createTestQueryClient, renderHook } from '@/test/render';

import { PROFILE_REPORT_REASONS, useReportProfile } from './profile-reports';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = jest.mocked(supabase.rpc);

beforeEach(() => jest.clearAllMocks());

it('lists the reasons in the order of the sheet', () => {
  expect(PROFILE_REPORT_REASONS).toEqual(['photo', 'text', 'impersonation', 'spam', 'other']);
});

it('reports a profile, and reads the friends again when it blocks too', async () => {
  rpc.mockResolvedValue({ data: true, error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const { result } = await renderHook(() => useReportProfile(), { queryClient });
  await act(() => result.current.mutateAsync({ userId: 'b', reason: 'spam', block: false }));
  expect(rpc).toHaveBeenCalledWith('report_profile', {
    reported: 'b',
    reason: 'spam',
    also_block: false,
  });
  expect(invalidate).not.toHaveBeenCalled();
  await act(() => result.current.mutateAsync({ userId: 'b', reason: 'photo', block: true }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'overview'] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed'] });
});

it('fails when the database refuses it', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'BB080' } } as never);
  const { result } = await renderHook(() => useReportProfile());
  let failed = false;
  await act(async () => {
    await result.current
      .mutateAsync({ userId: 'b', reason: 'spam', block: false })
      .catch(() => (failed = true));
  });
  expect(failed).toBe(true);
});
