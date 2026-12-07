import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { BiteSheet } from '@/coach/bite-sheet';
import { openChat } from '@/coach/bite-route';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Note } from '@/components/ui/note';
import { closeThen } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useMonthDayFormat } from '@/i18n/dates';
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/lib/links';
import { reportError } from '@/lib/reporting';
import { useUserId } from '@/providers/session-provider';
import { ThemeScheme, useTheme } from '@/theme';

import { PLANNED_PRICES } from './planned-prices';
import { PlanPicker } from './plan-picker';
import { STORE_OFFER_KEY, useStoreOffer, type Billing } from './prices';
import { useRestore } from './purchases';
import { reloadWhileStoreWrites } from './reload';
import { buy, type Bought } from './revenuecat';
import { STORE_NAME } from './store';
import { TRIAL_DAYS } from './trial';

/** What is due and when it renews, by whether the trial comes first and how it is billed. */
const TERMS = {
  'trial-yearly': 'premium.plans.termsTrialYearly',
  'trial-monthly': 'premium.plans.termsTrialMonthly',
  'paid-yearly': 'premium.plans.termsYearly',
  'paid-monthly': 'premium.plans.termsMonthly',
} as const;

/** That the store's account had the trial, named as the store names its accounts. */
const TRIAL_USED =
  Platform.OS === 'ios' ? 'premium.plans.trialUsedApple' : 'premium.plans.trialUsedGoogle';

const WELCOME_TRIAL = {
  yearly: 'premium.welcome.trialYearly',
  monthly: 'premium.welcome.trialMonthly',
} as const;

type PlansSheetProps = {
  /** False for a user who has had their trial, who starts premium straight away. */
  trial: boolean;
  /** The plan chosen at first: the one a paid user is on, or yearly. */
  initialBilling?: Billing;
  /** A paid user changing plan, for whom the sheet closes once it is bought, without a welcome. */
  changing?: boolean;
  onClose: () => void;
};

/** Where a purchase stands (ADR 0203). */
type Phase =
  | { kind: 'choose' }
  | { kind: 'buying' }
  | { kind: 'failed' }
  | { kind: 'pending' }
  | { kind: 'welcome'; bought: Bought; billing: Billing };

/**
 * The plans to choose from after the premium page (#411), bought in the store (#434): yearly or
 * monthly, what is due and when it renews, with Bite over the corner. Then a welcome to premium,
 * or why it did not go through. Always dark, as it stands apart from the page under it.
 */
export function PlansSheet(props: PlansSheetProps) {
  return (
    <ThemeScheme scheme="dark">
      <Plans {...props} />
    </ThemeScheme>
  );
}

function Plans({
  trial: trialOffered,
  initialBilling = 'yearly',
  changing,
  onClose,
}: PlansSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const offer = useStoreOffer();
  const [billing, setBilling] = useState<Billing>(initialBilling);
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const { restore } = useRestore(onClose);

  const ready = offer.status === 'ready' ? offer.offer : null;
  // The store decides at the purchase: a trial its account had is not offered again.
  const trialUsed = trialOffered && ready?.trialUsed === true;
  const trial = trialOffered && !trialUsed;
  const prices = ready?.prices ?? PLANNED_PRICES;
  const buying = phase.kind === 'buying';

  const purchase = async () => {
    if (!ready || !userId || buying) return;
    setPhase({ kind: 'buying' });
    const outcome = await buy(userId, ready.packages[billing]);
    switch (outcome.kind) {
      case 'bought':
        reloadWhileStoreWrites(queryClient);
        void queryClient.invalidateQueries({ queryKey: STORE_OFFER_KEY });
        if (changing) {
          onClose();
          return;
        }
        setPhase({ kind: 'welcome', bought: outcome.bought, billing });
        return;
      case 'cancelled':
        setPhase({ kind: 'choose' });
        return;
      case 'pending':
        setPhase({ kind: 'pending' });
        return;
      case 'failed':
        reportError('Buying premium failed', outcome.error);
        setPhase({ kind: 'failed' });
    }
  };

  if (phase.kind === 'welcome') {
    return (
      <Welcome
        bought={phase.bought}
        price={prices[phase.billing]}
        billing={phase.billing}
        onClose={onClose}
      />
    );
  }

  if (phase.kind === 'pending') {
    return (
      <BiteSheet
        title={t('premium.pending.title')}
        body={t('premium.pending.body', { store: STORE_NAME })}
        onClose={onClose}
      >
        <Note tone="info">{t('premium.pending.note')}</Note>
        <Button variant="secondary" label={t('premium.pending.ok')} onPress={onClose} />
      </BiteSheet>
    );
  }

  const price = prices[billing];
  return (
    <BiteSheet
      title={t(trial ? 'premium.plans.titleTrial' : 'premium.plans.title')}
      body={
        trial
          ? t('premium.plans.trialThen', { count: TRIAL_DAYS })
          : t(trialUsed ? TRIAL_USED : 'premium.plans.body')
      }
      // The store's own sheet is open while buying; leaving under it would lose the outcome.
      onClose={buying ? () => {} : onClose}
    >
      {offer.status === 'error' ? (
        <NoPrices onRetry={offer.retry} />
      ) : (
        <PlanPicker prices={prices} billing={billing} onChange={setBilling} disabled={buying} />
      )}
      {phase.kind === 'failed' ? (
        <Note tone="danger">{t('premium.plans.failed', { store: STORE_NAME })}</Note>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button
          label={
            phase.kind === 'failed'
              ? t('premium.plans.tryAgain')
              : trial
                ? t('premium.plans.startTrial', { count: TRIAL_DAYS })
                : t('premium.plans.start')
          }
          onPress={() => void purchase()}
          disabled={!ready}
          loading={buying || offer.status === 'loading'}
        />
        {offer.status === 'off' ? (
          <Text variant="captionStrong" color="primaryText" align="center">
            {t('premium.plans.soon')}
          </Text>
        ) : buying ? (
          <Text variant="captionStrong" color="textMuted" align="center">
            {t('premium.plans.confirming', { store: STORE_NAME })}
          </Text>
        ) : null}
      </View>
      {offer.status === 'error' || phase.kind === 'failed' ? null : (
        <Text variant="caption" color="textMuted" align="center">
          {t(TERMS[`${trial ? 'trial' : 'paid'}-${billing}`], { count: TRIAL_DAYS, price })}
        </Text>
      )}
      {buying ? null : (
        <View style={[styles.links, { gap: spacing.lg }]}>
          <TextLink tone="muted" label={t('premium.restore')} onPress={() => void restore()} />
          <TextLink
            tone="muted"
            label={t('premium.plans.terms')}
            onPress={() => void Linking.openURL(TERMS_URL)}
          />
          <TextLink
            tone="muted"
            label={t('premium.plans.privacy')}
            onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
          />
        </View>
      )}
    </BiteSheet>
  );
}

/** In place of the plans when the store's prices could not be read: nothing is sold without them. */
function NoPrices({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.noPrices,
        {
          gap: spacing.md,
          padding: spacing.lg,
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <Icon name="offline" size={28} color="textMuted" />
      <Text align="center">{t('premium.plans.noPrices', { store: STORE_NAME })}</Text>
      <Button
        variant="secondary"
        size="small"
        label={t('premium.plans.tryAgain')}
        onPress={onRetry}
      />
    </View>
  );
}

/** Premium just bought: until when, what it costs after the trial, what it adds, and Bite. */
function Welcome({
  bought,
  price,
  billing,
  onClose,
}: {
  bought: Bought;
  price: string;
  billing: Billing;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const formatDay = useMonthDayFormat(new Date());
  const date = bought.until ? formatDay(bought.until) : null;
  const body =
    date === null
      ? t('premium.page.thanks')
      : bought.trial
        ? t(WELCOME_TRIAL[billing], { date, price })
        : t('premium.welcome.paid', { date });
  const adds = [
    t('premium.welcome.chat'),
    t('premium.welcome.photos'),
    t('premium.welcome.reviews'),
  ];
  return (
    <BiteSheet title={t('premium.welcome.title')} body={body} expression="happy" onClose={onClose}>
      <View
        style={[
          styles.adds,
          {
            gap: spacing.sm,
            padding: spacing.lg,
            borderRadius: radii.lg,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {adds.map((add) => (
          <View key={add} style={[styles.add, { gap: spacing.sm }]}>
            <Icon name="check" size={20} color="primary" />
            <Text variant="bodyStrong">{add}</Text>
          </View>
        ))}
      </View>
      <View style={{ gap: spacing.xs }}>
        <Button label={t('premium.welcome.bite')} onPress={closeThen(onClose, () => openChat())} />
        <Button variant="ghost" label={t('premium.welcome.done')} onPress={onClose} />
      </View>
    </BiteSheet>
  );
}

const styles = StyleSheet.create({
  links: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  noPrices: {
    alignItems: 'center',
    borderWidth: 1,
  },
  adds: {
    borderWidth: 1,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
