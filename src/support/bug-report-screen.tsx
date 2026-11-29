import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DashedButton } from '@/components/ui/dashed-button';
import { FormScreen } from '@/components/ui/form-screen';
import { Note } from '@/components/ui/note';
import { SwitchCard } from '@/components/ui/switch-card';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { discardPhotos, pickPhotos, preparePhoto } from '@/lib/photos';
import { reportError } from '@/lib/reporting';
import { useTheme } from '@/theme';

import { technicalDetails } from './bug-report';
import { contactError, useSendContactMessage } from './support';
import { MessageField, ReplyAddress, SentScreen, useReplyAddress } from './support-form';

/**
 * A bug report (ADR 0180): what went wrong, a screenshot if the user adds one, and the technical
 * details they see and can leave out. It reaches support as a problem, answered as a message is.
 */
export function BugReportScreen({ onBack }: { onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const { radii, spacing } = useTheme();
  const send = useSendContactMessage();
  const reply = useReplyAddress();
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [withDetails, setWithDetails] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const details = technicalDetails(i18n.language);

  if (sentTo !== null) {
    return <SentScreen title={t('support.bug.sentTitle')} email={sentTo} onBack={onBack} />;
  }

  const pick = async () => {
    const [picked] = await pickPhotos('library', 1);
    if (picked) {
      if (screenshot) discardPhotos([screenshot]);
      setScreenshot(picked);
    }
  };
  const remove = () => {
    if (screenshot) discardPhotos([screenshot]);
    setScreenshot(null);
    setUnreadable(false);
  };

  const busy = send.isPending || preparing;
  const ready = message.trim() !== '' && reply.valid;
  const error = unreadable
    ? t('support.bug.screenshotUnreadable')
    : send.error
      ? t(`support.contact.errors.${contactError(send.error)}`)
      : null;
  const submit = async () => {
    setUnreadable(false);
    setPreparing(true);
    let data: string | undefined;
    try {
      data = screenshot ? (await preparePhoto(screenshot)).data : undefined;
    } catch (cause) {
      reportError('Could not prepare the bug report’s screenshot', cause);
      setUnreadable(true);
      return;
    } finally {
      setPreparing(false);
    }
    send.mutate(
      {
        topic: 'problem',
        message,
        locale: i18n.language,
        ...(reply.email ? { email: reply.email } : {}),
        ...(withDetails ? { details } : {}),
        ...(data ? { screenshot: data } : {}),
      },
      {
        onSuccess: () => {
          remove();
          setSentTo(reply.replyTo);
        },
      },
    );
  };

  return (
    <FormScreen
      title={t('support.bug.title')}
      subtitle={t('support.bug.subtitle')}
      onBack={onBack}
      footer={
        <View style={{ gap: spacing.lg }}>
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button
            label={t('support.bug.send')}
            disabled={!ready}
            loading={busy}
            onPress={() => void submit()}
          />
        </View>
      }
    >
      <MessageField
        label={t('support.bug.message')}
        placeholder={t('support.bug.messagePlaceholder')}
        value={message}
        onChange={setMessage}
        editable={!busy}
      />
      {screenshot ? (
        <Card style={[styles.row, { gap: spacing.md }]}>
          <Image
            source={{ uri: screenshot }}
            accessibilityIgnoresInvertColors
            style={[styles.thumbnail, { borderRadius: radii.sm }]}
          />
          <Text variant="label" style={styles.flex}>
            {t('support.bug.screenshotAdded')}
          </Text>
          <TextLink label={t('support.bug.removeScreenshot')} tone="muted" onPress={remove} />
        </Card>
      ) : (
        <DashedButton
          icon="image"
          tone="muted"
          label={t('support.bug.addScreenshot')}
          onPress={() => void pick()}
        />
      )}
      <View style={{ gap: spacing.sm }}>
        <SwitchCard
          label={t('support.bug.details')}
          note={t('support.bug.detailsNote')}
          value={withDetails}
          onValueChange={setWithDetails}
        />
        {withDetails ? (
          <Text variant="caption" color="textMuted">
            {[details.app, `${details.system} · ${details.device}`, details.language].join('\n')}
          </Text>
        ) : null}
      </View>
      <ReplyAddress reply={reply} editable={!busy} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumbnail: {
    width: 40,
    height: 64,
  },
  flex: {
    flex: 1,
  },
});
