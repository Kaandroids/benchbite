import { Redirect, router } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { HighFivesScreen } from '@/friends/high-fives-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function HighFivesRoute() {
  // Friends open only from the developer tools until the first version is whole (#967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <HighFivesScreen
      onBack={() => router.back()}
      onOpenFriend={(friendId) => router.push(`/friends/profile/${friendId}`)}
    />
  );
}
