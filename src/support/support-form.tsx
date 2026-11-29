import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View } from 'react-native';

import { EmailField } from '@/account/account-fields';
import { Button } from '@/components/ui/button';
import { FieldLabel, useFieldStyle } from '@/components/ui/field';
import { MessageView } from '@/components/ui/message-view';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useIsAccount, useUserEmail } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { isContactEmail, MAX_MESSAGE } from './support';

// The parts the contact form and the bug report share (ADR 0180).

/**
 * The address a message to support is answered at: an account's own, or the one a guest types.
 * `email` is what to send for a guest, nothing for an account, as the function uses its own.
 */
export function useReplyAddress() {
  const isAccount = useIsAccount();
  const accountEmail = useUserEmail();
  const [typed, setTyped] = useState('');
  const own = isAccount && accountEmail ? accountEmail : null;
  const replyTo = own ?? typed.trim();
  return {
    own,
    typed,
    setTyped,
    replyTo,
    valid: isContactEmail(replyTo),
    email: isAccount ? undefined : replyTo,
  };
}

/** Where the answer goes: a line with an account's address, or a field for a guest's. */
export function ReplyAddress({
  reply,
  editable,
}: {
  reply: ReturnType<typeof useReplyAddress>;
  editable: boolean;
}) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  if (reply.own) {
    return (
      <Text variant="caption" color="textMuted">
        {t('support.contact.replyTo', { email: reply.own })}
      </Text>
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <EmailField value={reply.typed} onChange={reply.setTyped} editable={editable} />
      <Text variant="caption" color="textMuted">
        {t('support.contact.guestReply')}
      </Text>
    </View>
  );
}

/** A message of several lines, up to the length the function takes. */
export function MessageField({
  label,
  placeholder,
  value,
  onChange,
  editable,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  editable: boolean;
}) {
  const { colors, spacing } = useTheme();
  const field = useFieldStyle();
  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel text={label} />
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        editable={editable}
        multiline
        maxLength={MAX_MESSAGE}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        textAlignVertical="top"
        style={[field, styles.message, { paddingTop: spacing.md, paddingBottom: spacing.md }]}
      />
    </View>
  );
}

/** The screen after a message went: where the answer will go, and the way back. */
export function SentScreen({
  title,
  email,
  onBack,
}: {
  title: string;
  email: string;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Screen onBack={onBack} footer={<Button label={t('support.contact.done')} onPress={onBack} />}>
      <MessageView
        icon="check"
        tone="success"
        title={title}
        message={t('support.contact.sentText', { email })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  message: {
    minHeight: 140,
  },
});
