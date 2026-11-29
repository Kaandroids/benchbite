import { nativeApplicationVersion, nativeBuildVersion } from 'expo-application';
import { modelName } from 'expo-device';
import { Platform } from 'react-native';

import type { BugDetails } from '@shared/contact_limits';

/**
 * The technical details a bug report carries if the user leaves them on (ADR 0180): the app's
 * version and build, the system, the device and the app's language. Nothing about the user.
 */
export function technicalDetails(language: string): Required<BugDetails> {
  const system =
    Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  return {
    app: `${nativeApplicationVersion ?? '?'} (${nativeBuildVersion ?? '?'})`,
    system: `${system} ${Platform.Version}`,
    device: modelName ?? 'Unknown',
    language,
  };
}
