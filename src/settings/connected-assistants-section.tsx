import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { Card, listDivider } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { PillButton } from '@/components/ui/pill-button';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useDateFormat } from '@/i18n/dates';
import { CONNECT_ASSISTANT_URL } from '@/lib/links';
import { openWebsite } from '@/lib/open-website';
import { useOpenPremium } from '@/premium/open-premium';
import { usePlanSummary } from '@/premium/plan';
import { useTheme } from '@/theme';

import {
  useConnectedAssistants,
  useDisconnectAssistant,
  type ConnectedAssistant,
} from './connected-assistants';
import { DisconnectSheet } from './disconnect-sheet';

const TILE_SIZE = 40;

/**
 * The settings' connected assistants (#849): each assistant the user connected, as Claude or
 * ChatGPT, with when, and a way to disconnect it, which asks first in a sheet. With none, how to
 * connect one, or, without premium, a way to premium, which the connector needs.
 */
export function ConnectedAssistantsSection() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const assistants = useConnectedAssistants();
  const disconnect = useDisconnectAssistant();
  const [asking, setAsking] = useState<ConnectedAssistant | null>(null);

  if (!assistants.data) {
    return (
      <Card style={[styles.state, { gap: spacing.sm, padding: spacing.lg }]}>
        {assistants.isError ? (
          <>
            <Text variant="caption" color="textMuted" align="center">
              {t('settings.assistants.error')}
            </Text>
            <TextLink label={t('common.tryAgain')} onPress={() => void assistants.refetch()} />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
        )}
      </Card>
    );
  }

  if (assistants.data.length === 0) {
    return <NoneConnected />;
  }

  return (
    <>
      <Card list>
        {assistants.data.map((assistant, index) => (
          <AssistantRow
            key={assistant.clientId}
            assistant={assistant}
            first={index === 0}
            onDisconnect={() => {
              disconnect.reset();
              setAsking(assistant);
            }}
          />
        ))}
      </Card>
      <Text variant="caption" color="textMuted">
        {t('settings.assistants.note')}
      </Text>
      {asking ? (
        <DisconnectSheet
          name={asking.name}
          disconnecting={disconnect.isPending}
          failed={disconnect.isError}
          onDisconnect={() =>
            disconnect.mutate(asking.clientId, { onSuccess: () => setAsking(null) })
          }
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}

type AssistantRowProps = {
  assistant: ConnectedAssistant;
  first: boolean;
  onDisconnect: () => void;
};

/** An assistant with its logo, or its first letter, the day it was connected, and Disconnect. */
function AssistantRow({ assistant, first, onDisconnect }: AssistantRowProps) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const date = useDateFormat('medium');
  const [logoFailed, setLogoFailed] = useState(false);
  const tile = { width: TILE_SIZE, height: TILE_SIZE, borderRadius: radii.md };
  return (
    <View
      style={[
        styles.row,
        { gap: spacing.md, paddingVertical: spacing.md },
        listDivider(first, colors.border),
      ]}
    >
      {assistant.logoUri && !logoFailed ? (
        <Image
          source={{ uri: assistant.logoUri }}
          style={tile}
          accessibilityIgnoresInvertColors
          onError={() => setLogoFailed(true)}
        />
      ) : (
        <View style={[tile, styles.letter, { backgroundColor: colors.iconBackground }]}>
          <Text variant="headline" color="primary">
            {assistant.name.trim().charAt(0).toUpperCase()}
          </Text>
        </View>
      )}
      <View style={styles.flex}>
        <Text variant="label">{assistant.name}</Text>
        <Text variant="caption" color="textMuted">
          {t('settings.assistants.connectedOn', { date: date(assistant.connectedAt) })}
        </Text>
      </View>
      <PillButton
        label={t('settings.assistants.disconnect')}
        accessibilityLabel={t('settings.assistants.disconnectLabel', { name: assistant.name })}
        variant="danger"
        onPress={onDisconnect}
      />
    </View>
  );
}

/** No assistant connected: how to connect one, or, without premium, a way to premium. */
function NoneConnected() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const plan = usePlanSummary();
  const openPremium = useOpenPremium();
  const free = plan.data?.plan === 'free';
  return (
    <Card style={[styles.empty, { gap: spacing.md, padding: spacing.lg }]}>
      <IconTile name="link" size={TILE_SIZE} />
      <View style={[styles.flex, { gap: spacing.xs }]}>
        <Text variant="label">{t('settings.assistants.none')}</Text>
        <Text variant="caption" color="textMuted">
          {free ? t('settings.assistants.withPremium') : t('settings.assistants.howTo')}
        </Text>
        {plan.data ? (
          <TextLink
            label={free ? t('settings.assistants.seePremium') : t('settings.assistants.connect')}
            icon={free ? undefined : 'link'}
            onPress={free ? openPremium : () => openWebsite(CONNECT_ASSISTANT_URL)}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  letter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  state: {
    alignItems: 'center',
  },
  empty: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
});
