import { router } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { EditProfileScreen } from '@/profile/edit-profile-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function EditProfileRoute() {
  return (
    <EditProfileScreen
      onBack={() => router.back()}
      onCreateAccount={() => router.push('/account/create')}
    />
  );
}
