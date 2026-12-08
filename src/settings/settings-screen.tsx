import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AccountSection, DeleteAccountButton } from '@/account/account-section';
import { HealthSection } from '@/health/health-section';
import { PrivacySection } from '@/privacy/privacy-section';
import { HelpSection } from '@/support/help-section';
import { healthStore } from '@/health/health';
import { Screen } from '@/components/ui/screen';
import { Caption } from '@/components/ui/caption';
import { useTheme } from '@/theme';
import { hasWatch } from '@/watch/types';
import { WatchSection } from '@/watch/watch-section';
import { useWatchStatus } from '@/watch/watch-status';
import { useIsAccount } from '@/providers/session-provider';

import { AppearanceSection } from './appearance-section';
import { ConnectedAssistantsSection } from './connected-assistants-section';
import { LanguageSection } from './language-section';
import { LegalSection } from './legal-section';
import { PlanSection } from './plan-section';
import { ProfileSection } from './profile-section';
import { UnitsSection } from './units-section';
import { WaterGoalSection } from './water-goal-section';

/** The app's settings: the user's plan, then one section per topic. */
export function SettingsScreen() {
  const { t } = useTranslation();
  const watch = hasWatch(useWatchStatus());
  const isAccount = useIsAccount();
  return (
    <Screen onBack={() => router.back()} title={t('settings.title')}>
      <PlanSection />
      <Section title={t('settings.profile')}>
        <ProfileSection />
      </Section>
      <Section title={t('settings.account')}>
        <AccountSection />
      </Section>
      {healthStore ? (
        <Section title={t('settings.health')}>
          <HealthSection />
        </Section>
      ) : null}
      {watch ? (
        <Section title={t('settings.watch')}>
          <WatchSection />
        </Section>
      ) : null}
      <Section title={t('settings.waterGoal')}>
        <WaterGoalSection />
      </Section>
      <Section title={t('settings.units')}>
        <UnitsSection />
      </Section>
      <Section title={t('settings.appearance')}>
        <AppearanceSection />
      </Section>
      <Section title={t('settings.language')}>
        <LanguageSection />
      </Section>
      <Section title={t('settings.privacy.title')}>
        <PrivacySection />
      </Section>
      {isAccount ? (
        <Section title={t('settings.assistants.title')}>
          <ConnectedAssistantsSection />
        </Section>
      ) : null}
      <Section title={t('settings.help.title')}>
        <HelpSection />
      </Section>
      <Section title={t('settings.legal.title')}>
        <LegalSection />
      </Section>
      <DeleteAccountButton />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Caption accessibilityRole="header">{title}</Caption>
      {children}
    </View>
  );
}
