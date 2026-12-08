import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Card } from '@/components/ui/card';
import { LinkRow } from '@/components/ui/link-row';
import { IMPRINT_URL, TERMS_URL } from '@/lib/links';
import { openWebsite } from '@/lib/open-website';

/**
 * The settings' legal section (#679): the terms of use and the imprint on the website, in the
 * app's language, and the licences and credits (#29). The privacy policy is with the consents.
 */
export function LegalSection() {
  const { t } = useTranslation();
  return (
    <Card list>
      <LinkRow
        first
        label={t('settings.legal.terms')}
        icon="link"
        onPress={() => openWebsite(TERMS_URL)}
      />
      <LinkRow
        label={t('settings.legal.imprint')}
        icon="link"
        onPress={() => openWebsite(IMPRINT_URL)}
      />
      <LinkRow
        label={t('licences.title')}
        icon="forward"
        hint={t('settings.licences.hint')}
        onPress={() => router.push('/licences')}
      />
    </Card>
  );
}
