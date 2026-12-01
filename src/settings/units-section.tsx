import { useTranslation } from 'react-i18next';

import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { UNIT_CHOICES, unitsKey, useSetUnits, useUnits } from '@/profile/units';

/** The units of weight and height, as one choice of four (#793). */
export function UnitsSection() {
  const { t } = useTranslation();
  const units = useUnits();
  const setUnits = useSetUnits();
  if (units.data === undefined) {
    return null;
  }
  return (
    <>
      <SegmentedControl
        accessibilityLabel={t('settings.units')}
        options={UNIT_CHOICES.map((choice) => ({
          value: unitsKey(choice),
          label: t(`settings.unitChoices.${unitsKey(choice)}`),
        }))}
        value={unitsKey(units.data)}
        onChange={(value) => {
          const chosen = UNIT_CHOICES.find((choice) => unitsKey(choice) === value);
          if (chosen) setUnits.mutate(chosen);
        }}
      />
      <Text variant="caption" color="textMuted">
        {t('settings.unitsNote')}
      </Text>
    </>
  );
}
