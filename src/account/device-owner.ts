import { useEffect } from 'react';

import { forgetHealthOnDevice } from '@/health/connection';
import { readItem, writeItem } from '@/lib/device-storage';
import { reportError } from '@/lib/reporting';
import { forgetUnitsOnDevice } from '@/profile/units';
import { useUserId } from '@/providers/session-provider';
import { cancelReminders } from '@/reminders/reminders';
import { saveReminderMinutes } from '@/reminders/settings';
import { forgetAgreementsOnDevice } from '@/requirements/kept-agreements';
import { endSession, forgetEndedSessions } from '@/sessions/session';

/**
 * The user whose workout in progress, reminders, health connection and accepted terms the device
 * keeps.
 */
const OWNER_KEY = 'device.owner';

/**
 * Makes the signed-in user the owner of what the device keeps for its user. When another user
 * signs in, or a new guest replaces one, the previous user's workout in progress, reminders and
 * connection to the health store go (ADR 0031, ADR 0108). The same user signing in again keeps
 * them, and so does a guest who creates an account, as their id stays the same.
 */
export function claimDevice(userId: string) {
  const owner = readItem(OWNER_KEY);
  if (owner === userId) {
    return;
  }
  writeItem(OWNER_KEY, userId);
  // A device without an owner kept nothing for anyone else: it is new, or from before owners.
  if (owner === null) {
    return;
  }
  forgetUserOnDevice();
}

/**
 * Forgets what the device keeps for its user: the workout in progress, how workouts ended, the
 * reminders, the connection to the health store, the terms they accepted and their units. For another user
 * who signs in, and for a user who starts again after withdrawing the health data consent
 * (ADR 0145).
 */
export function forgetUserOnDevice() {
  endSession({ saved: false });
  // How the user's workouts ended is theirs, and no watch of the next user's needs it.
  forgetEndedSessions();
  saveReminderMinutes(null);
  void cancelReminders().catch((error: unknown) =>
    reportError('Could not cancel the reminders', error),
  );
  // The access the phone's store allowed stays: it is the phone owner's, and nothing is read
  // before the user connects again with their own consent (ADR 0108).
  forgetHealthOnDevice();
  // What the device kept of the terms and the consent the user agreed to, which a new
  // onboarding records anew.
  forgetAgreementsOnDevice();
  // The units shown until the profile is read, offline.
  forgetUnitsOnDevice();
}

/** Claims the device for each user that signs in. */
export function useClaimDevice() {
  const userId = useUserId();
  useEffect(() => {
    if (userId) {
      claimDevice(userId);
    }
  }, [userId]);
}
