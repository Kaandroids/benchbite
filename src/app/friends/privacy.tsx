import { Redirect, router } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { PrivacyScreen } from '@/friends/privacy-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function FriendsPrivacyRoute() {
  // Friends open only from the developer tools until the first version is whole (#966, #967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <PrivacyScreen
      onBack={() => router.back()}
      onOpenFriend={(friendId) => router.push(`/friends/sharing/${friendId}`)}
      onOpenBlocked={() => router.push('/friends/list')}
    />
  );
}
