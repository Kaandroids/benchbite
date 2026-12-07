import { createTestQueryClient } from '@/test/render';

import { reloadAfterPlanChange, reloadAfterStoreChange } from './reload';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('reloadAfterPlanChange', () => {
  it('loads again everything that depends on the plan', async () => {
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    await reloadAfterPlanChange(queryClient);
    for (const queryKey of [['workouts'], ['workout-limits'], ['ai', 'access'], ['plan-summary']]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey });
    }
  });
});

describe('reloadAfterStoreChange', () => {
  afterEach(() => jest.useRealTimers());

  it("reads the store's offer again, and the plan again while the webhook writes it", async () => {
    jest.useFakeTimers();
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    reloadAfterStoreChange(queryClient);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['store-offer'] });
    const planReloads = () =>
      invalidate.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === 'plan-summary').length;

    await jest.advanceTimersByTimeAsync(0);
    expect(planReloads()).toBe(1);
    await jest.advanceTimersByTimeAsync(10_000);
    expect(planReloads()).toBe(3);
    await jest.advanceTimersByTimeAsync(90_000);
    expect(planReloads()).toBe(5);
  });
});
