import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { FriendSharingScreen } from '@/friends/friend-sharing-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function FriendSharingRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Friends open only from the developer tools until the first version is whole (#966, #967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return <FriendSharingScreen friendId={id} onBack={() => router.back()} />;
}
