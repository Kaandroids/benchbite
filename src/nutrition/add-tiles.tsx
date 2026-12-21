import { useTranslation } from 'react-i18next';

import { ActionCard } from '@/components/ui/action-card';

type AddTilesProps = {
  /** Opens the sheet that logs a meal from photos. */
  onPhoto: () => void;
};

/**
 * The other ways to add food, under the search: for now a photo that Bite estimates, the full
 * width. A barcode tile joins it once scanning ships (#945).
 */
export function AddTiles({ onPhoto }: AddTilesProps) {
  const { t } = useTranslation();
  return (
    <ActionCard
      icon="camera"
      iconColor="dinner"
      iconBackground="dinnerBackground"
      title={t('nutrition.search.photo')}
      hint={t('nutrition.search.photoHint')}
      label={t('nutrition.photo.camera')}
      onPress={onPhoto}
    />
  );
}
