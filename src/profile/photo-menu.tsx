import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { afterSheetCloses, Sheet, SheetTitle } from '@/components/ui/sheet';
import { TextLink } from '@/components/ui/text-link';
import { pickSquarePhoto, type PhotoSource } from '@/lib/photos';
import { reportError } from '@/lib/reporting';
import { useTheme } from '@/theme';

type PhotoMenuProps = {
  /** Offers to remove the photo, when there is one. */
  canRemove: boolean;
  /** Called with the photo taken or chosen; not when none was. */
  onPick: (uri: string) => void;
  onRemove: () => void;
  onClose: () => void;
};

/** Takes a profile photo, chooses one from the library, or removes it (#973). */
export function PhotoMenu({ canRemove, onPick, onRemove, onClose }: PhotoMenuProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();

  const pick = (source: PhotoSource) => {
    onClose();
    // The camera and the library are screens of their own, which iOS shows only once the sheet
    // has closed.
    afterSheetCloses(() => {
      pickSquarePhoto(source)
        .then((uri) => {
          if (uri) {
            onPick(uri);
          }
        })
        // A picker that fails to open leaves the photo as it was.
        .catch((error: unknown) => reportError('Could not pick a profile photo', error));
    });
  };

  return (
    <Sheet onClose={onClose}>
      <SheetTitle>{t('profile.photo.title')}</SheetTitle>
      <View style={{ gap: spacing.md }}>
        <Button label={t('photoSheet.take')} onPress={() => pick('camera')} />
        <Button
          label={t('photoSheet.choose')}
          variant="secondary"
          onPress={() => pick('library')}
        />
        {canRemove ? (
          <TextLink
            label={t('profile.photo.remove')}
            tone="danger"
            icon="trash"
            onPress={() => {
              onRemove();
              onClose();
            }}
          />
        ) : null}
        <Button label={t('photoSheet.cancel')} variant="ghost" onPress={onClose} />
      </View>
    </Sheet>
  );
}
