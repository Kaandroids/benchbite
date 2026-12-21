import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { BiteAvatar } from '@/coach/bite-avatar';
import { Button } from '@/components/ui/button';
import { closeThen } from '@/components/ui/sheet';
import { Sparkles } from '@/components/ui/sparkles';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useIsAccount } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { AccountFirstSheet } from './account-first-sheet';
import type { FreeSummary } from './plan';
import { PlansSheet } from './plans-sheet';
import { PLANNED_PRICES } from './planned-prices';
import { trialStatusOf, useStoreOffer, type TrialStatus } from './prices';
import { useRestore } from './purchases';
import { purchasesKey } from './revenuecat';
import { STORE_NAME } from './store';
import { TRIAL_DAYS } from './trial';

/** Bite cheering over a page's title and what it says under it, at the top of a premium page. */
export function PremiumHero({
  size,
  title,
  subtitle,
}: {
  size: number;
  title: string;
  subtitle: string;
}) {
  const { spacing } = useTheme();
  return (
    <View style={[styles.hero, { gap: spacing.xs, marginTop: -spacing.lg }]}>
      <Sparkles size={size + 24}>
        <BiteAvatar size={size} expression="happy" looksAbout />
      </Sparkles>
      <Text variant="title" align="center" accessibilityRole="header">
        {title}
      </Text>
      <Text color="textMuted" align="center">
        {subtitle}
      </Text>
    </View>
  );
}

/**
 * Restores a purchase, at the top of a page that offers premium. A guest is asked for an account
 * first, as premium stays with an account (ADR 0078).
 */
export function RestoreLink() {
  const { t } = useTranslation();
  const restore = useRestore();
  const isAccount = useIsAccount();
  const [asking, setAsking] = useState(false);
  const close = () => setAsking(false);
  return (
    <>
      <TextLink
        tone="muted"
        size="regular"
        label={t('premium.restore')}
        // From the session rather than the plan summary, which this link shows before it loads and
        // on paid plans; where purchases are off, restoring says that they open soon instead.
        onPress={() => (isAccount || !purchasesKey() ? void restore() : setAsking(true))}
      />
      {asking ? (
        <AccountFirstSheet
          onCreate={closeThen(close, () => router.push('/account/create'))}
          onLogIn={closeThen(close, () => router.push('/account/login'))}
          onClose={close}
        />
      ) : null}
    </>
  );
}

/** The line under the button, naming the yearly price billed first, by where the trial stands. */
const PRICE_LINE = {
  offered: 'premium.page.then',
  had: 'premium.page.from',
  usedInStore: 'premium.page.from',
  unknown: 'premium.page.fromTrialUnknown',
} as const satisfies Record<TrialStatus, string>;

/**
 * The way to premium at the foot of a page, on the free plan: to the plans, through an account
 * first for a guest, trying it free for a user whom neither the server nor the store says has had
 * the trial. While the store cannot tell, no trial is promised (ADR 0233).
 */
export function GetPremiumFooter({ free }: { free: FreeSummary }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const [shown, setShown] = useState<'plans' | 'account' | null>(null);
  const offer = useStoreOffer();
  const prices = offer.status === 'ready' ? offer.offer.prices : PLANNED_PRICES;
  const trial = trialStatusOf(free.hadTrial, offer);
  const close = () => setShown(null);

  return (
    <View style={{ gap: spacing.sm }}>
      <Button
        label={
          trial === 'offered' ? t('premium.page.try', { count: TRIAL_DAYS }) : t('premium.page.get')
        }
        onPress={() => setShown(free.accountRequired ? 'account' : 'plans')}
      />
      <Text variant="caption" color="textMuted" align="center">
        {t(PRICE_LINE[trial], {
          yearly: prices.yearly,
          monthly: prices.yearlyPerMonth,
          store: STORE_NAME,
        })}
      </Text>
      {/* The sheet reads the store's answer itself; it is told only the server's record. */}
      {shown === 'plans' ? <PlansSheet trial={!free.hadTrial} onClose={close} /> : null}
      {shown === 'account' ? (
        <AccountFirstSheet
          onCreate={closeThen(close, () => router.push('/account/create'))}
          onLogIn={closeThen(close, () => router.push('/account/login'))}
          onClose={close}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
  },
});
