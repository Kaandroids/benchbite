import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Card, type CardProps } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { PlanRow } from '@/components/ui/plan-row';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { healthStore } from './health';
import { READ_LOOKS, readTexts } from './reads';
import { useStoreName } from './use-store-name';
import type { useReadAsk } from './use-read-ask';

/**
 * Asks once whether to read a kind from the health store, for a user who connected it before the
 * kind was read (ADR 0100, 0103); it hides once they answer. Android only (ADR 0235). A compact row like the plan's cards,
 * whose round button brings the kind in, with a faint red badge on its corner for not now. The
 * screen holds the asking, to place the card.
 */
export function ReadAskCard({
  ask: { kind, asking, busy, bringIn, notNow },
  entering,
}: {
  ask: ReturnType<typeof useReadAsk>;
  entering?: CardProps['entering'];
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const storeName = useStoreName();
  if (!asking) return null;
  const look = READ_LOOKS[kind];
  const texts = readTexts(kind, healthStore);

  return (
    // The badge comes in with the card, so both are in one animated view.
    <Animated.View entering={entering}>
      <Card>
        <PlanRow
          icon={look.icon}
          color={look.color}
          background={look.background}
          caption={t('health.ask.from', { store: storeName })}
          title={t(`health.ask.${texts}.title`)}
          actionIcon="plus"
          actionLabel={t(`health.ask.${texts}.bringIn`)}
          onAction={() => void bringIn()}
          disabled={busy}
        >
          <Text variant="caption" color="textMuted">
            {t(`health.ask.${texts}.body`)}
          </Text>
        </PlanRow>
      </Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('health.ask.notNow')}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={notNow}
        hitSlop={10}
        style={({ pressed }) => [
          styles.close,
          { backgroundColor: colors.surface, opacity: busy ? 0.4 : pressed ? 0.6 : 1 },
        ]}
      >
        {/* The faint red, its border and its cross lighter still, so not now stays quiet. */}
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.dangerFaintBackground }]}
        />
        <View
          style={[StyleSheet.absoluteFill, styles.ring, { borderColor: colors.dangerFaintBorder }]}
        />
        <View style={styles.faint}>
          <Icon name="close" size={11} color="danger" weight="bold" />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const SIZE = 26;

const styles = StyleSheet.create({
  // On the card's corner, half outside it, on the surface so the screen does not show through.
  close: {
    position: 'absolute',
    top: -SIZE / 3,
    right: -SIZE / 3,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ring: {
    borderRadius: SIZE / 2,
    borderWidth: 1.5,
    opacity: 0.6,
  },
  faint: {
    opacity: 0.6,
  },
});
