import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { TextLink } from '@/components/ui/text-link';

/**
 * "How we work these out", under figures the app works out, to their sources (ADR 0221): the
 * onboarding's own copy of the screen while it runs, else the app's.
 */
export function SourcesLink({ href = '/sources' }: { href?: '/sources' | '/onboarding/sources' }) {
  const { t } = useTranslation();
  return (
    <TextLink
      label={t('sources.link')}
      icon="info"
      align="start"
      onPress={() => router.push(href)}
    />
  );
}
