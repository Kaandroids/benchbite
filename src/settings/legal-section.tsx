import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { Card } from '@/components/ui/card';
import { LinkRow } from '@/components/ui/link-row';
import { IMPRINT_URL, inLanguage, TERMS_URL } from '@/lib/links';

/**
 * The settings' legal section (#679): the terms of use and the imprint on the website, in the
 * app's language, and the licences and credits (#29). The privacy policy is with the consents.
 */
export function LegalSection() {
  const { t, i18n } = useTranslation();
  const open = (url: string) => void Linking.openURL(inLanguage(url, i18n.language));
  return (
    <Card list>
      <LinkRow
        first
        label={t('settings.legal.terms')}
        icon="link"
        onPress={() => open(TERMS_URL)}
      />
      <LinkRow label={t('settings.legal.imprint')} icon="link" onPress={() => open(IMPRINT_URL)} />
      <LinkRow
        label={t('licences.title')}
        icon="forward"
        hint={t('settings.licences.hint')}
        onPress={() => router.push('/licences')}
      />
    </Card>
  );
}
