import { router } from 'expo-router';

import { SectionErrorBoundary } from '@/components/error-screen';
import { BugReportScreen } from '@/support/bug-report-screen';

// In place of the screen when it fails as it draws, with the way to Today (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default function BugReportRoute() {
  return <BugReportScreen onBack={() => router.back()} />;
}
