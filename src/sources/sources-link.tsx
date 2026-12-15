import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { TextLink } from '@/components/ui/text-link';

/** "How we work these out", under figures the app works out, to their sources (ADR 0221). */
export function SourcesLink() {
  const { t } = useTranslation();
  return (
    <TextLink
      label={t('sources.link')}
      icon="info"
      align="start"
      onPress={() => router.push('/sources')}
    />
  );
}
