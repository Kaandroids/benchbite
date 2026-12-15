import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { MEASUREMENT_KINDS, setShownKinds, useShownKinds } from './measurements';

/**
 * The measurements to show and log, each turned on or off. Those turned off are only hidden: what
 * was logged of them stays.
 */
export function ChooseMeasurementsSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const shown = useShownKinds();
  return (
    <Sheet onClose={onClose}>
      <View style={{ gap: spacing.xs }}>
        <SheetTitle>{t('measurements.chooseTitle')}</SheetTitle>
        <Text color="textMuted">{t('measurements.chooseNote')}</Text>
      </View>
      <View>
        {MEASUREMENT_KINDS.map((kind) => {
          const name = t(`measurements.kinds.${kind}`);
          const on = shown.includes(kind);
          return (
            <View
              key={kind}
              style={[styles.row, { gap: spacing.md, borderTopColor: colors.track }]}
            >
              <View style={styles.flex}>
                <Text variant="bodyStrong">{name}</Text>
                {kind === 'neck' ? (
                  <Text variant="caption" color="textMuted">
                    {t('measurements.neckNote')}
                  </Text>
                ) : null}
              </View>
              <Switch
                accessibilityLabel={name}
                value={on}
                onValueChange={(value) =>
                  setShownKinds(
                    MEASUREMENT_KINDS.filter((each) =>
                      each === kind ? value : shown.includes(each),
                    ),
                  )
                }
              />
            </View>
          );
        })}
      </View>
      <Button label={t('measurements.done')} onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderTopWidth: 1,
  },
  flex: {
    flex: 1,
  },
});
