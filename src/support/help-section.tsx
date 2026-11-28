import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { SettingRow } from '@/components/ui/setting-row';

/** The settings' Help (ADR 0180): the way to write to support. */
export function HelpSection() {
  const { t } = useTranslation();
  return (
    <SettingRow
      label={t('support.contact.title')}
      note={t('settings.help.contactNote')}
      hint={t('settings.help.contactHint')}
      icon={{ name: 'mail', color: 'dinner', background: 'dinnerBackground' }}
      onPress={() => router.push('/contact')}
    />
  );
}
