// The onboarding's state on the device: the draft of an unfinished onboarding, and whether it was
// finished. Both are kept per user, so a new guest account never sees another user's answers, and
// read synchronously, so the app can choose its first screen without waiting.
//
// The draft holds health data (sex, birth year, height, weight), so it is kept in memory only and
// never written to the device, whose storage goes into iCloud and Google backups (ADR 0182): an
// onboarding left when the app closes starts again. Whether it was finished is stored.
//
// Storage errors are logged and treated as "nothing stored": the worst case is going through the
// onboarding again, which is better than an app that crashes on launch.
import { Storage } from 'expo-sqlite/kv-store';

import { readItem, writeItem } from '@/lib/device-storage';
import { reportError } from '@/lib/reporting';

import type { Step } from './steps';
import type { OnboardingAnswers } from './types';

const PREFIX = 'onboarding.';
/** Where earlier versions of the app stored the draft; removed when the app starts. */
const DRAFT_SUFFIX = '.draft';

export type Draft = { step: Step; answers: OnboardingAnswers };

const completedKey = (userId: string) => `${PREFIX}${userId}.completed`;

/** Each user's draft, for as long as the app runs. */
const drafts = new Map<string, Draft>();

export function loadDraft(userId: string): Draft | null {
  return drafts.get(userId) ?? null;
}

export function saveDraft(userId: string, draft: Draft) {
  drafts.set(userId, draft);
}

export function clearDraft(userId: string) {
  drafts.delete(userId);
}

/** Forgets every draft, as closing the app does; for tests. */
export function forgetDrafts() {
  drafts.clear();
}

export function loadCompleted(userId: string): boolean {
  return readItem(completedKey(userId)) === 'true';
}

export function saveCompleted(userId: string, completed: boolean) {
  writeItem(completedKey(userId), completed ? 'true' : null);
}

/**
 * Removes what other users left on this device, such as the draft of a guest account that was
 * replaced, and every draft an earlier version of the app stored. Drafts hold health data, so they
 * should not outlive their account, nor stay on the device.
 */
export function forgetOtherUsers(userId: string) {
  for (const other of drafts.keys()) {
    if (other !== userId) {
      drafts.delete(other);
    }
  }
  try {
    for (const key of Storage.getAllKeysSync()) {
      const own = key.startsWith(`${PREFIX}${userId}.`);
      if (key.startsWith(PREFIX) && (!own || key.endsWith(DRAFT_SUFFIX))) {
        Storage.removeItemSync(key);
      }
    }
  } catch (error) {
    reportError('Could not remove the onboarding data of other users', error);
  }
}
