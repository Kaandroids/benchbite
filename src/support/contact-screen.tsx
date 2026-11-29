import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { FieldLabel } from '@/components/ui/field';
import { FormScreen } from '@/components/ui/form-screen';
import { Note } from '@/components/ui/note';
import { useTheme } from '@/theme';

import { CONTACT_TOPICS, contactError, type ContactTopic, useSendContactMessage } from './support';
import { MessageField, ReplyAddress, SentScreen, useReplyAddress } from './support-form';

/**
 * A message to support (ADR 0180): a topic and the message, answered at the account's address, or
 * for a guest at the one they give. Then a screen that says it was sent.
 */
export function ContactScreen({ onBack }: { onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const { spacing } = useTheme();
  const send = useSendContactMessage();
  const reply = useReplyAddress();
  const [topic, setTopic] = useState<ContactTopic>('question');
  const [message, setMessage] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo !== null) {
    return <SentScreen title={t('support.contact.sentTitle')} email={sentTo} onBack={onBack} />;
  }

  const ready = message.trim() !== '' && reply.valid;
  const error = send.error ? t(`support.contact.errors.${contactError(send.error)}`) : null;
  const submit = () =>
    send.mutate(
      { topic, message, locale: i18n.language, ...(reply.email ? { email: reply.email } : {}) },
      { onSuccess: () => setSentTo(reply.replyTo) },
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
      <MessageField
        label={t('support.contact.message')}
        placeholder={t('support.contact.messagePlaceholder')}
        value={message}
        onChange={setMessage}
        editable={!send.isPending}
      />
      <ReplyAddress reply={reply} editable={!send.isPending} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
