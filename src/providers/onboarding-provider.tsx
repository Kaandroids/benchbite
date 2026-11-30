import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { forgetUserOnDevice } from '@/account/device-owner';
import { supabase } from '@/lib/supabase';
import {
  clearDraft,
  forgetOtherUsers,
  loadCompleted,
  loadDraft,
  saveCompleted,
  saveDraft,
  type Draft,
} from '@/onboarding/storage';
import { pruneAnswers, type Step } from '@/onboarding/steps';
import type { OnboardingAnswers } from '@/onboarding/types';

import { useIsAccount, useSession } from './session-provider';

type OnboardingContextValue = {
  /** Whether the onboarding was finished. The app's screens are only available then. */
  completed: boolean;
  /**
   * Whether the app waits for the server to say if an account that signed in on this device
   * finished the onboarding elsewhere, so the onboarding does not flash up before it skips.
   */
  checking: boolean;
  /** The step the user is on and the answers so far. */
  draft: Draft;
  /** Records the step on screen, so that the onboarding resumes there while the app runs. */
  setStep: (step: Step) => void;
  /** Merges answers into the draft. */
  answer: (answers: OnboardingAnswers) => void;
  /** Marks the onboarding as finished and discards the draft. */
  complete: () => void;
  /** Starts the onboarding again, for development. */
  reset: () => void;
  /**
   * Starts again after the health data consent was withdrawn (ADR 0145): the onboarding, with
   * nothing of before kept in the app.
   */
  restart: () => void;
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

/** How long the app waits for the server's answer before it shows the onboarding anyway. */
export const CHECK_TIMEOUT_MS = 3000;

const EMPTY_DRAFT: Draft = { step: 'welcome', answers: {} };

/** Used until the session is ready; the app shows nothing before that. */
const LOADING: OnboardingContextValue = {
  completed: false,
  checking: false,
  draft: EMPTY_DRAFT,
  setStep: () => {},
  answer: () => {},
  complete: () => {},
  reset: () => {},
  restart: () => {},
};

/**
 * Holds the onboarding's state of the signed-in user: whether it was finished, stored on the
 * device, and the draft, kept in memory while the app runs (ADR 0182). When the user changes, for
 * example because a new guest account replaced an expired one, the state is loaded again for the
 * new user.
 */
export function OnboardingProvider({ children }: PropsWithChildren) {
  const sessionState = useSession();
  const user = sessionState.status === 'ready' ? sessionState.session.user : null;
  const isAccount = useIsAccount();

  if (!user) {
    return <OnboardingContext value={LOADING}>{children}</OnboardingContext>;
  }
  return (
    <UserOnboardingProvider key={user.id} userId={user.id} isAccount={isAccount}>
      {children}
    </UserOnboardingProvider>
  );
}

/**
 * The server decides whether the onboarding was finished; the copy on the device answers
 * immediately and while offline.
 */
function UserOnboardingProvider({
  userId,
  isAccount,
  children,
}: PropsWithChildren<{ userId: string; isAccount: boolean }>) {
  const [completed, setCompleted] = useState(() => {
    forgetOtherUsers(userId);
    return loadCompleted(userId);
  });
  // A guest always starts on this device. An account that has not finished the onboarding here was
  // most likely signed in to after finishing it elsewhere.
  const [checking, setChecking] = useState(() => isAccount && !completed);
  const [draft, setDraft] = useState(() => loadDraft(userId) ?? EMPTY_DRAFT);

  // Finishing the onboarding, here or as the server reports it: the answers are saved, so the draft
  // with them goes.
  // Whether the onboarding was finished since it last started again, here or as the server
  // reported it: only then does an answer of the check below no longer finish it.
  const answered = useRef(false);

  const finish = useCallback(() => {
    answered.current = true;
    saveCompleted(userId, true);
    clearDraft(userId);
    setDraft(EMPTY_DRAFT);
    setCompleted(true);
  }, [userId]);

  const startOver = useCallback(() => {
    saveCompleted(userId, false);
    clearDraft(userId);
    setDraft(EMPTY_DRAFT);
    setCompleted(false);
  }, [userId]);

  const queryClient = useQueryClient();
  const restart = useCallback(() => {
    startOver();
    forgetUserOnDevice();
    queryClient.clear();
    // An onboarding finished again, on another phone, finishes it here too.
    answered.current = false;
  }, [startOver, queryClient]);

  // Someone who finished the onboarding on another device, after signing in to their account,
  // skips it here too. The server is asked once per user, and again whenever the app returns to
  // the foreground, so starting offline only delays the check. Only its first answer finishes the
  // onboarding, so restarting it from the gallery sticks. A finished onboarding whose profile is
  // gone, as after the health data consent was withdrawn on another device (ADR 0145), starts
  // again at any answer, so that this one stops logging data that may not be kept.
  useEffect(() => {
    answered.current = false;
    let stopped = false;
    const check = async () => {
      if (stopped) {
        return;
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('onboarding_completed_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (stopped) {
        return;
      }
      // Without an answer, the onboarding shows; it still skips once the server answers.
      if (error) {
        setChecking(false);
        return;
      }
      if (data?.onboarding_completed_at) {
        if (!answered.current) {
          finish();
        }
        // So that restarting it from the gallery sticks.
        answered.current = true;
      } else if (loadCompleted(userId)) {
        restart();
      }
      setChecking(false);
    };
    void check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void check();
      }
    });
    return () => {
      stopped = true;
      subscription.remove();
    };
  }, [userId, finish, restart]);

  // A slow answer does not hold the app up: the onboarding shows, and still skips once it comes.
  useEffect(() => {
    if (!checking) {
      return;
    }
    const timeout = setTimeout(() => setChecking(false), CHECK_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [checking]);

  // Builds on the latest draft, so that answering and moving on in one handler both count. A
  // draft that did not change is neither saved nor rendered again. Once the onboarding is
  // finished, the last step may still be on screen and record itself; that is ignored, so the
  // discarded draft is not written back.
  const update = useCallback(
    (change: (current: Draft) => Draft) => {
      if (completed) {
        return;
      }
      setDraft((current) => {
        const next = change(current);
        if (next !== current) {
          saveDraft(userId, next);
        }
        return next;
      });
    },
    [completed, userId],
  );

  // The functions keep their identity while the draft changes, so that the screens' effects
  // that depend on them run once per focus, not after every answer.
  const actions = useMemo(
    () => ({
      // Returning the same draft for the same step lets React skip the render.
      setStep: (step: Step) =>
        update((current) => (current.step === step ? current : { ...current, step })),
      answer: (answers: OnboardingAnswers) =>
        update((current) => ({
          ...current,
          answers: pruneAnswers({ ...current.answers, ...answers }),
        })),
      complete: finish,
      restart,
      reset: startOver,
    }),
    [update, finish, restart, startOver],
  );

  const value = useMemo(
    (): OnboardingContextValue => ({ completed, checking, draft, ...actions }),
    [completed, checking, draft, actions],
  );

  return <OnboardingContext value={value}>{children}</OnboardingContext>;
}

export function useOnboarding(): OnboardingContextValue {
  const value = use(OnboardingContext);
  if (!value) {
    throw new Error('useOnboarding must be used inside an OnboardingProvider');
  }
  return value;
}
