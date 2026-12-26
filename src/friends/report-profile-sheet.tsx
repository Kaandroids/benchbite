import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { CheckBox } from '@/components/ui/check-box';
import { RadioRow } from '@/components/ui/radio-row';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import {
  PROFILE_REPORT_REASONS,
  type ProfileReportReason,
  useReportProfile,
} from './profile-reports';

type ReportProfileSheetProps = {
  userId: string;
  /** Called once the report is sent, with whether the owner was blocked too. */
  onSent: (blocked: boolean) => void;
  onClose: () => void;
};

/**
 * What is wrong with a friend's profile (#970, screen 13): one reason of five, blocking them too,
 * which is ticked to begin with, and Send report once a reason is chosen. Rendered while open.
 */
export function ReportProfileSheet({ userId, onSent, onClose }: ReportProfileSheetProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [reason, setReason] = useState<ProfileReportReason>();
  const [block, setBlock] = useState(true);
  const report = useReportProfile();

  // Kept open while it sends: closed, the sheet would miss the answer, and with it what follows.
  const close = () => {
    if (!report.isPending) onClose();
  };
  const send = () => {
    if (!reason) return;
    report.mutate({ userId, reason, block }, { onSuccess: () => onSent(block) });
  };

  return (
    <Sheet onClose={close}>
      <SheetTitle>{t('friends.report.title')}</SheetTitle>
      <Text color="textMuted">{t('friends.report.question')}</Text>
      <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
        {PROFILE_REPORT_REASONS.map((option) => (
          <RadioRow key={option} checked={option === reason} onPress={() => setReason(option)}>
            <Text variant="bodyStrong" style={styles.flex}>
              {t(`friends.report.reasons.${option}`)}
            </Text>
          </RadioRow>
        ))}
      </View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: block }}
        onPress={() => {
          void Haptics.selectionAsync();
          setBlock(!block);
        }}
        style={({ pressed }) => [
          styles.row,
          {
            gap: spacing.md,
            paddingVertical: spacing.sm,
            backgroundColor: pressed ? colors.trackPressed : undefined,
          },
        ]}
      >
        <CheckBox checked={block} />
        <Text variant="bodyStrong" style={styles.flex}>
          {t('friends.report.block')}
        </Text>
      </Pressable>
      {report.isError ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {t('friends.report.failed')}
        </Text>
      ) : null}
      <Button
        label={t('friends.report.send')}
        disabled={!reason}
        loading={report.isPending}
        onPress={send}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
