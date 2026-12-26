import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { FriendProfileScreen } from '@/friends/friend-profile-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function FriendProfileRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Friends open only from the developer tools until the first version is whole (#966, #967).
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <FriendProfileScreen
      friendId={id}
      onBack={() => router.back()}
      onOpenSharing={() => router.push(`/friends/sharing/${id}`)}
      onEnded={(done) => router.dismissTo({ pathname: '/friends/list', params: { done } })}
    />
  );
}
