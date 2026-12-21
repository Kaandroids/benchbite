import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { useFieldStyle } from '@/components/ui/field';
import { Radio } from '@/components/ui/radio';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { MAX_REPORT_NOTE, REPORT_REASONS, type ReportReason, useReportAnswer } from './reports';

type ReportSheetProps = {
  /** The stored id of the answer reported. */
  messageId: number;
  /** Called once the report is sent, to close the sheet and thank the user. */
  onSent: () => void;
  onClose: () => void;
};

/**
 * What is wrong with one of Bite's answers (#944, ADR 0231): one reason of four, a note if the user
 * likes, and Send report once a reason is chosen. Rendered while open.
 */
export function ReportSheet({ messageId, onSent, onClose }: ReportSheetProps) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const field = useFieldStyle();
  const [reason, setReason] = useState<ReportReason>();
  const [note, setNote] = useState('');
  const report = useReportAnswer();

  const send = () => {
    if (!reason) return;
    report.mutate({ messageId, reason, note }, { onSuccess: onSent });
  };

  return (
    <Sheet onClose={onClose}>
      <SheetTitle>{t('bite.report.title')}</SheetTitle>
      <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
        {REPORT_REASONS.map((option) => {
          const checked = option === reason;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => setReason(option)}
              style={[
                styles.row,
                {
                  gap: spacing.md,
                  padding: spacing.md,
                  borderRadius: radii.lg,
                  borderWidth: 2,
                  borderColor: checked ? colors.primary : colors.border,
                  backgroundColor: checked ? colors.selected : colors.surface,
                },
              ]}
            >
              <Text variant="bodyStrong" style={styles.flex}>
                {t(`bite.report.reasons.${option}`)}
              </Text>
              <Radio checked={checked} />
            </Pressable>
          );
        })}
      </View>
      <TextInput
        accessibilityLabel={t('bite.report.note')}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={MAX_REPORT_NOTE}
        placeholder={t('bite.report.note')}
        placeholderTextColor={colors.placeholder}
        textAlignVertical="top"
        style={[field, styles.note, { paddingTop: spacing.md, paddingBottom: spacing.md }]}
      />
      {report.isError ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {t('bite.report.failed')}
        </Text>
      ) : null}
      <Button
        label={t('bite.report.send')}
        disabled={!reason}
        loading={report.isPending}
        onPress={send}
      />
    </Sheet>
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
  note: {
    minHeight: 96,
  },
});
