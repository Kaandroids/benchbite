import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import type { FriendEnded } from '@/friends/friends';
import { FriendsListScreen } from '@/friends/friends-list-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function FriendsListRoute() {
  const { done } = useLocalSearchParams<{ done?: FriendEnded }>();
  // Friends open only from the developer tools until the first version is whole (#966, #967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <FriendsListScreen
      onBack={() => router.back()}
      onAdd={() => router.push('/friends/add')}
      onCreateAccount={() => router.push('/account/create')}
      onOpenPrivacy={() => router.push('/friends/privacy')}
      onOpenProfile={(friendId) => router.push(`/friends/profile/${friendId}`)}
      done={done}
      onDoneShown={() => router.setParams({ done: undefined })}
    />
  );
}
