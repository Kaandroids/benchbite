import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View } from 'react-native';

import { EmailField } from '@/account/account-fields';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { FieldLabel, useFieldStyle } from '@/components/ui/field';
import { FormScreen } from '@/components/ui/form-screen';
import { MessageView } from '@/components/ui/message-view';
import { Note } from '@/components/ui/note';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useIsAccount, useUserEmail } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import {
  CONTACT_TOPICS,
  contactError,
  MAX_MESSAGE,
  type ContactTopic,
  useSendContactMessage,
} from './support';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * A message to support (ADR 0180): a topic and the message, answered at the account's address, or
 * for a guest at the one they give. Then a screen that says it was sent.
 */
export function ContactScreen({ onBack }: { onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors, spacing } = useTheme();
  const field = useFieldStyle();
  const isAccount = useIsAccount();
  const accountEmail = useUserEmail();
  const send = useSendContactMessage();
  const [topic, setTopic] = useState<ContactTopic>('question');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo !== null) {
    return (
      <Screen
        onBack={onBack}
        footer={<Button label={t('support.contact.done')} onPress={onBack} />}
      >
        <MessageView
          icon="check"
          tone="success"
          title={t('support.contact.sentTitle')}
          message={t('support.contact.sentText', { email: sentTo })}
        />
      </Screen>
    );
  }

  const replyTo = isAccount && accountEmail ? accountEmail : email.trim();
  const ready = message.trim() !== '' && EMAIL.test(replyTo);
  const error = send.error ? t(`support.contact.errors.${contactError(send.error)}`) : null;
  const submit = () =>
    send.mutate(
      {
        topic,
        message,
        locale: i18n.language,
        ...(isAccount ? {} : { email: replyTo }),
      },
      { onSuccess: () => setSentTo(replyTo) },
    );

  return (
    <FormScreen
      title={t('support.contact.title')}
      subtitle={t('support.contact.subtitle')}
      onBack={onBack}
      footer={
        <View style={{ gap: spacing.lg }}>
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button
            label={t('support.contact.send')}
            disabled={!ready}
            loading={send.isPending}
            onPress={submit}
          />
        </View>
      }
    >
      <View style={{ gap: spacing.sm }}>
        <FieldLabel text={t('support.contact.topic')} />
        <View style={[styles.chips, { gap: spacing.sm }]}>
          {CONTACT_TOPICS.map((value) => (
            <Chip
              key={value}
              tone="neutral"
              label={t(`support.contact.topics.${value}`)}
              selected={topic === value}
              onPress={() => setTopic(value)}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: spacing.sm }}>
        <FieldLabel text={t('support.contact.message')} />
        <TextInput
          accessibilityLabel={t('support.contact.message')}
          value={message}
          onChangeText={setMessage}
          editable={!send.isPending}
          multiline
          maxLength={MAX_MESSAGE}
          placeholder={t('support.contact.messagePlaceholder')}
          placeholderTextColor={colors.placeholder}
          textAlignVertical="top"
          style={[field, styles.message, { paddingTop: spacing.md, paddingBottom: spacing.md }]}
        />
      </View>
      {isAccount && accountEmail ? (
        <Text variant="caption" color="textMuted">
          {t('support.contact.replyTo', { email: accountEmail })}
        </Text>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <EmailField value={email} onChange={setEmail} editable={!send.isPending} />
          <Text variant="caption" color="textMuted">
            {t('support.contact.guestReply')}
          </Text>
        </View>
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  message: {
    minHeight: 140,
  },
});
