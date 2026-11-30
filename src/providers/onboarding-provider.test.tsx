import { QueryClientProvider } from '@tanstack/react-query';
import type { PropsWithChildren } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { forgetUserOnDevice } from '@/account/device-owner';
import { supabase } from '@/lib/supabase';
import { sessionValue } from '@/test/context-mocks';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import { forgetDrafts, loadDraft, saveDraft } from '@/onboarding/storage';

import { CHECK_TIMEOUT_MS, OnboardingProvider, useOnboarding } from './onboarding-provider';
import { useIsAccount, useSession } from './session-provider';

jest.mock('@/account/device-owner', () => ({ forgetUserOnDevice: jest.fn() }));
jest.mock('expo-sqlite/kv-store', () => {
  const items = new Map<string, string>();
  return {
    Storage: {
      items,
      getItemSync: (key: string) => items.get(key) ?? null,
      setItemSync: (key: string, value: string) => void items.set(key, value),
      removeItemSync: (key: string) => void items.delete(key),
      getAllKeysSync: () => [...items.keys()],
    },
  };
});

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));

jest.mock('./session-provider', () => ({ useSession: jest.fn(), useIsAccount: jest.fn() }));

const { items: stored } = jest.requireMock<{ Storage: { items: Map<string, string> } }>(
  'expo-sqlite/kv-store',
).Storage;

const maybeSingle = jest.fn();
const eq = jest.fn(() => ({ maybeSingle }));
const select = jest.fn(() => ({ eq }));

let appStateListener: ((state: AppStateStatus) => void) | undefined;
const removeAppStateListener = jest.fn();

function signIn(userId: string | null, isAnonymous = true) {
  jest
    .mocked(useSession)
    .mockReturnValue(sessionValue(userId ?? { status: 'loading' }, { isAnonymous }));
  jest.mocked(useIsAccount).mockReturnValue(userId !== null && !isAnonymous);
}

/** A profile whose onboarding was finished, as the server answers. */
const FINISHED = { onboarding_completed_at: '2026-10-01T10:00:00Z' };

/** The user's draft as the app holds it. */
const heldDraft = (userId: string) => loadDraft(userId);

function renderOnboarding(queryClient = createTestQueryClient()) {
  return renderHook(() => useOnboarding(), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <OnboardingProvider>{children}</OnboardingProvider>
      </QueryClientProvider>
    ),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  stored.clear();
  forgetDrafts();
  signIn('user-1');
  jest.mocked(supabase.from).mockReturnValue({ select } as never);
  maybeSingle.mockResolvedValue({ data: null, error: null });
  appStateListener = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener as (state: AppStateStatus) => void;
    return { remove: removeAppStateListener };
  });
});

describe('OnboardingProvider', () => {
  it('starts at the welcome step while the session is loading', async () => {
    signIn(null);
    const { result } = await renderOnboarding();
    expect(result.current.completed).toBe(false);
    expect(result.current.draft).toEqual({ step: 'welcome', answers: {} });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('loads the draft held for the user and the stored completed flag', async () => {
    saveDraft('user-1', { step: 'height', answers: { goal: 'lose_fat' } });
    const { result } = await renderOnboarding();
    expect(result.current.draft).toEqual({ step: 'height', answers: { goal: 'lose_fat' } });
    expect(result.current.completed).toBe(false);

    stored.set('onboarding.user-1.completed', 'true');
    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    const { result: completed } = await renderOnboarding();
    expect(completed.current.completed).toBe(true);
  });

  it('merges and prunes answers and saves the draft', async () => {
    const { result } = await renderOnboarding();
    await act(() => result.current.answer({ goal: 'lose_fat', targetWeightKg: 70 }));
    await act(() => result.current.answer({ weightKg: 80 }));
    expect(result.current.draft.answers).toEqual({
      goal: 'lose_fat',
      targetWeightKg: 70,
      weightKg: 80,
    });

    await act(() => result.current.answer({ goal: 'stay_healthy' }));
    expect(result.current.draft.answers).toEqual({ goal: 'stay_healthy', weightKg: 80 });
    expect(heldDraft('user-1')).toEqual({
      step: 'welcome',
      answers: { goal: 'stay_healthy', weightKg: 80 },
    });
    // Health data: the answers are never written to the device.
    expect([...stored.keys()].filter((key) => key.endsWith('.draft'))).toEqual([]);
  });

  it('starts the onboarding again after the app closed in the middle of it', async () => {
    const { result } = await renderOnboarding();
    await act(() => result.current.answer({ goal: 'lose_fat', weightKg: 80 }));
    await act(() => result.current.setStep('weight'));
    // What closing the app forgets.
    forgetDrafts();

    const { result: again } = await renderOnboarding();
    expect(again.current.draft).toEqual({ step: 'welcome', answers: {} });
    expect(again.current.completed).toBe(false);
  });

  it('removes a draft an earlier version stored on the device', async () => {
    stored.set(
      'onboarding.user-1.draft',
      JSON.stringify({ version: 1, step: 'height', answers: { weightKg: 80 } }),
    );
    stored.set('onboarding.user-1.completed', 'true');
    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    await renderOnboarding();
    expect(stored.has('onboarding.user-1.draft')).toBe(false);
    expect(stored.get('onboarding.user-1.completed')).toBe('true');
  });

  // Regression: new functions after every answer ran the steps' focus effects again, which let a
  // quick second tap open the next step twice.
  it('keeps its functions while the draft changes', async () => {
    const { result } = await renderOnboarding();
    const { setStep, answer, complete, reset } = result.current;
    await act(() => result.current.answer({ goal: 'lose_fat' }));
    await act(() => result.current.setStep('goal'));
    expect(result.current.draft).toMatchObject({ step: 'goal', answers: { goal: 'lose_fat' } });
    expect(result.current.setStep).toBe(setStep);
    expect(result.current.answer).toBe(answer);
    expect(result.current.complete).toBe(complete);
    expect(result.current.reset).toBe(reset);
  });

  it('saves the step', async () => {
    const { result } = await renderOnboarding();
    await act(() => result.current.setStep('goal'));
    expect(result.current.draft.step).toBe('goal');
    expect(heldDraft('user-1')).toMatchObject({ step: 'goal' });
  });

  it('marks the onboarding completed and clears the draft', async () => {
    const { result } = await renderOnboarding();
    await act(() => result.current.setStep('summary'));
    await act(() => result.current.complete());
    expect(result.current.completed).toBe(true);
    expect(result.current.draft).toEqual({ step: 'welcome', answers: {} });
    expect(stored.get('onboarding.user-1.completed')).toBe('true');
    expect(heldDraft('user-1')).toBeNull();

    // The last step may record itself once more; that must not bring the draft back.
    await act(() => result.current.setStep('summary'));
    expect(heldDraft('user-1')).toBeNull();
  });

  it('starts again on reset', async () => {
    stored.set('onboarding.user-1.completed', 'true');
    const { result } = await renderOnboarding();
    await act(() => result.current.reset());
    expect(result.current.completed).toBe(false);
    expect(stored.has('onboarding.user-1.completed')).toBe(false);

    await act(() => result.current.setStep('goal'));
    expect(heldDraft('user-1')).toMatchObject({ step: 'goal' });
  });

  it('marks the onboarding completed when the server says it was finished', async () => {
    saveDraft('user-1', { step: 'weight', answers: { weightKg: 80 } });
    maybeSingle.mockResolvedValue({
      data: { onboarding_completed_at: '2026-10-01T10:00:00Z' },
      error: null,
    });
    const { result } = await renderOnboarding();
    await waitFor(() => expect(result.current.completed).toBe(true));
    expect(supabase.from).toHaveBeenCalledWith('profiles');
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(stored.get('onboarding.user-1.completed')).toBe('true');
    // The answers are on the server, so the draft with health data goes.
    expect(heldDraft('user-1')).toBeNull();
    expect(result.current.draft.answers).toEqual({});
  });

  it('keeps a finished onboarding whose profile is there', async () => {
    stored.set('onboarding.user-1.completed', 'true');
    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    const { result } = await renderOnboarding();
    await waitFor(() => expect(maybeSingle).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.completed).toBe(true);
    expect(stored.get('onboarding.user-1.completed')).toBe('true');
  });

  it('starts again once the profile of a finished onboarding is gone, with nothing kept', async () => {
    stored.set('onboarding.user-1.completed', 'true');
    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(['plan'], 'kept');
    const { result } = await renderOnboarding(queryClient);
    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(1));
    expect(result.current.completed).toBe(true);

    // The health data consent was withdrawn on another phone, which deleted the profile.
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await act(async () => appStateListener?.('active'));

    await waitFor(() => expect(result.current.completed).toBe(false));
    expect(stored.get('onboarding.user-1.completed')).toBeUndefined();
    expect(queryClient.getQueryData(['plan'])).toBeUndefined();
    // The workout in progress, the reminders and the health connection go too.
    expect(forgetUserOnDevice).toHaveBeenCalled();
  });

  it('finishes again once the onboarding is finished again on another phone', async () => {
    stored.set('onboarding.user-1.completed', 'true');
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const { result } = await renderOnboarding();
    await waitFor(() => expect(result.current.completed).toBe(false));

    // Opened again before the onboarding is finished on the other phone.
    await act(async () => appStateListener?.('active'));
    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(2));

    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    await act(async () => appStateListener?.('active'));
    await waitFor(() => expect(result.current.completed).toBe(true));
  });

  it('keeps an onboarding restarted from the gallery, though the profile is there', async () => {
    stored.set('onboarding.user-1.completed', 'true');
    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    const { result } = await renderOnboarding();
    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(1));

    await act(() => result.current.reset());
    await act(async () => appStateListener?.('active'));
    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(2));
    expect(result.current.completed).toBe(false);
  });

  it('asks the server again whenever the app returns to the foreground', async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    const { result } = await renderOnboarding();
    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(1));

    await act(async () => appStateListener?.('background'));
    expect(maybeSingle).toHaveBeenCalledTimes(1);

    maybeSingle.mockResolvedValue({ data: FINISHED, error: null });
    await act(async () => appStateListener?.('active'));
    await waitFor(() => expect(result.current.completed).toBe(true));
    expect(maybeSingle).toHaveBeenCalledTimes(2);

    await act(async () => appStateListener?.('active'));
    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(3));
    expect(result.current.completed).toBe(true);
  });

  it('does not wait for the server for a guest', async () => {
    const { result } = await renderOnboarding();
    expect(result.current.checking).toBe(false);
  });

  it('waits for the server for an account that has not finished the onboarding here', async () => {
    signIn('user-1', false);
    let answer: (value: unknown) => void = () => {};
    maybeSingle.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result } = await renderOnboarding();
    expect(result.current).toMatchObject({ checking: true, completed: false });
    await act(async () =>
      answer({ data: { onboarding_completed_at: '2026-10-01T10:00:00Z' }, error: null }),
    );
    expect(result.current.checking).toBe(false);
    expect(result.current.completed).toBe(true);
  });

  it('shows the onboarding to an account when the server does not answer', async () => {
    signIn('user-1', false);
    maybeSingle.mockResolvedValue({ data: null, error: new Error('offline') });
    const { result } = await renderOnboarding();
    await waitFor(() => expect(result.current.checking).toBe(false));
    expect(result.current.completed).toBe(false);
  });

  it('stops waiting for a server that does not answer in time, and still skips once it does', async () => {
    jest.useFakeTimers();
    try {
      signIn('user-1', false);
      let answer: (value: unknown) => void = () => {};
      maybeSingle.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { result } = await renderOnboarding();
      expect(result.current.checking).toBe(true);
      await act(async () => jest.advanceTimersByTime(CHECK_TIMEOUT_MS));
      expect(result.current).toMatchObject({ checking: false, completed: false });
      await act(async () =>
        answer({ data: { onboarding_completed_at: '2026-10-01T10:00:00Z' }, error: null }),
      );
      expect(result.current.completed).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not wait for an account that finished the onboarding here', async () => {
    signIn('user-1', false);
    stored.set('onboarding.user-1.completed', 'true');
    const { result } = await renderOnboarding();
    expect(result.current.checking).toBe(false);
  });

  it('stops listening for the foreground on unmount', async () => {
    const { unmount } = await renderOnboarding();
    await unmount();
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('gives a different user a fresh state and forgets other users', async () => {
    saveDraft('user-1', { step: 'height', answers: { goal: 'lose_fat' } });
    stored.set('onboarding.user-3.completed', 'true');
    stored.set('unrelated', 'kept');
    const { result, rerender } = await renderOnboarding();
    expect(result.current.draft.step).toBe('height');

    signIn('user-2');
    await rerender({});
    expect(result.current.draft).toEqual({ step: 'welcome', answers: {} });
    expect(result.current.completed).toBe(false);
    expect(heldDraft('user-1')).toBeNull();
    expect(stored.has('onboarding.user-3.completed')).toBe(false);
    expect(stored.get('unrelated')).toBe('kept');
    expect(eq).toHaveBeenLastCalledWith('user_id', 'user-2');
  });
});

describe('useOnboarding', () => {
  it('throws outside an OnboardingProvider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(renderHook(() => useOnboarding())).rejects.toThrow(
      'useOnboarding must be used inside an OnboardingProvider',
    );
  });
});
