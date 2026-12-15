import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { View } from 'react-native';

import { SettingRow } from '@/components/ui/setting-row';
import { useTheme } from '@/theme';

/**
 * The settings' Help (ADR 0180): the ways to write to support and to report a bug, and the sources
 * of the health information (ADR 0221).
 */
export function HelpSection() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <SettingRow
        label={t('support.contact.title')}
        note={t('settings.help.contactNote')}
        hint={t('settings.help.contactHint')}
        icon={{ name: 'mail', color: 'dinner', background: 'dinnerBackground' }}
        onPress={() => router.push('/contact')}
      />
      <SettingRow
        label={t('support.bug.title')}
        note={t('settings.help.bugNote')}
        hint={t('settings.help.bugHint')}
        icon={{ name: 'bug', color: 'snack', background: 'snackBackground' }}
        onPress={() => router.push('/bug-report')}
      />
      <SettingRow
        label={t('settings.help.sourcesTitle')}
        note={t('settings.help.sourcesNote')}
        hint={t('settings.help.sourcesHint')}
        icon={{ name: 'document', color: 'info', background: 'infoBackground' }}
        onPress={() => router.push('/sources')}
      />
    </View>
  );
}
