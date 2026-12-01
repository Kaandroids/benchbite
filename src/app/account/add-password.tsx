import { Redirect, router } from 'expo-router';

import { AddPasswordScreen } from '@/account/add-password-screen';
import { SectionErrorBoundary } from '@/components/error-screen';
import { useIsAccount } from '@/providers/session-provider';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function AddPasswordRoute() {
  // Only an account can have a password, also when a link opens this screen.
  if (!useIsAccount()) {
    return <Redirect href="/" />;
  }
  return <AddPasswordScreen onBack={() => router.back()} onAdded={() => router.back()} />;
}
