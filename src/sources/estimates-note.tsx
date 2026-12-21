import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';

/**
 * "These are estimates, not medical advice.", beside figures the app works out for the user, as
 * the body fat estimate, the heart rate zones and the water goal (ADR 0234).
 */
export function EstimatesNote({ align }: { align?: 'center' }) {
  const { t } = useTranslation();
  return (
    <Text variant="caption" color="textMuted" align={align}>
      {t('sources.estimates')}
    </Text>
  );
}
