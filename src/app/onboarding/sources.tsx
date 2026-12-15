import { SectionErrorBoundary } from '@/components/error-screen';
import { SourcesScreen } from '@/sources/sources-screen';

// In place of the screen when it fails as it draws (ADR 0150).
export const ErrorBoundary = SectionErrorBoundary;

export default SourcesScreen;
