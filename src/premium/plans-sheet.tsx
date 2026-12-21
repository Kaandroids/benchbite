import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { BiteSheet } from '@/coach/bite-sheet';
import { openChat } from '@/coach/bite-route';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Note } from '@/components/ui/note';
import { closeThen } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useMonthDayFormat } from '@/i18n/dates';
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/lib/links';
import { openWebsite } from '@/lib/open-website';
import { reportError } from '@/lib/reporting';
import { useUserId } from '@/providers/session-provider';
import { ThemeScheme, useTheme } from '@/theme';

import { PlanPicker } from './plan-picker';
import {
  planPricesOf,
  trialStatusOf,
  useStoreOffer,
  type Billing,
  type TrialStatus,
} from './prices';
import { useRestore } from './purchases';
import { reloadAfterStoreChange } from './reload';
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

/** What the sheet says under its title when no trial is promised, by where the trial stands. */
const BODY = {
  had: 'premium.plans.body',
  usedInStore: TRIAL_USED,
  unknown: 'premium.plans.trialUnknown',
} as const satisfies Record<Exclude<TrialStatus, 'offered'>, string>;

const WELCOME_TRIAL = {
  yearly: 'premium.welcome.trialYearly',
  monthly: 'premium.welcome.trialMonthly',
} as const;

type PlansSheetProps = {
  /**
   * Whether the server's record says the user has had the trial, or no trial may be offered at all,
   * as to a paid user changing plan; premium then starts straight away. The sheet asks the store
   * itself (ADR 0233).
   */
  hadTrial: boolean;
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

function Plans({ hadTrial, initialBilling = 'yearly', changing, onClose }: PlansSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const offer = useStoreOffer();
  const [billing, setBilling] = useState<Billing>(initialBilling);
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const restore = useRestore(onClose);

  const ready = offer.status === 'ready' ? offer.offer : null;
  // The store decides at the purchase: a trial its account had is not offered again, and one it
  // cannot tell about is not promised (ADR 0233).
  const status = trialStatusOf(hadTrial, offer);
  const trial = status === 'offered';
  const prices = planPricesOf(offer);
  const buying = phase.kind === 'buying';

  const purchase = async () => {
    if (!ready || !userId || buying) return;
    setPhase({ kind: 'buying' });
    const outcome = await buy(userId, ready.packages[billing]);
    switch (outcome.kind) {
      case 'bought':
        reloadAfterStoreChange(queryClient);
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
        status === 'offered' ? t('premium.plans.trialThen', { count: TRIAL_DAYS }) : t(BODY[status])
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
            onPress={() => openWebsite(TERMS_URL)}
          />
          <TextLink
            tone="muted"
            label={t('premium.plans.privacy')}
            onPress={() => openWebsite(PRIVACY_POLICY_URL)}
          />
        </View>
      )}
    </BiteSheet>
  );
}

/** In place of the plans when the store's prices could not be read: nothing is sold without them. */
function NoPrices({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    // A card cannot be an alert itself, so a view around it says the prices are missing.
    <View accessibilityRole="alert">
      <Card style={styles.noPrices}>
        <Icon name="offline" size={28} color="textMuted" />
        <Text align="center">{t('premium.plans.noPrices', { store: STORE_NAME })}</Text>
        <Button
          variant="secondary"
          size="small"
          label={t('premium.plans.tryAgain')}
          onPress={onRetry}
        />
      </Card>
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
  const { spacing } = useTheme();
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
      <Card style={{ gap: spacing.sm }}>
        {adds.map((add) => (
          <View key={add} style={[styles.add, { gap: spacing.sm }]}>
            <Icon name="check" size={20} color="primary" />
            <Text variant="bodyStrong">{add}</Text>
          </View>
        ))}
      </Card>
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
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
