import { Redirect, router } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { FriendsHomeScreen } from '@/friends/friends-home-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function FriendsRoute() {
  // Friends open only from the developer tools until the first version is whole (#967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <FriendsHomeScreen
      onBack={() => router.back()}
      onAdd={() => router.push('/friends/add')}
      onOpenList={() => router.push('/friends/list')}
      onOpenPrivacy={() => router.push('/friends/privacy')}
      onOpenProfile={() => router.push('/profile')}
      onOpenFriend={(friendId) => router.push(`/friends/profile/${friendId}`)}
      onOpenSharing={(friendId) => router.push(`/friends/sharing/${friendId}`)}
      onOpenHighFives={() => router.push('/friends/high-fives')}
      onCreateAccount={() => router.push('/account/create')}
    />
  );
}
