import { Redirect, router } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { AddFriendScreen } from '@/friends/add-friend-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function AddFriendRoute() {
  // Friends open only from the developer tools until the first version is whole (#966, #967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <AddFriendScreen
      onBack={() => router.back()}
      onOpenProfile={() => router.push('/profile')}
      onCreateAccount={() => router.push('/account/create')}
      onOpenFriends={() => router.push('/friends/list')}
      onOpenSharing={(friendId) => router.push(`/friends/sharing/${friendId}`)}
    />
  );
}
