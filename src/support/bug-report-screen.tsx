import { useEffect, useRef, useState } from 'react';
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
import { MAX_PHOTOS } from '@shared/photos';

import { discardPhotos, pickPhotos, preparePhoto } from '@/lib/photos';
import { reportError } from '@/lib/reporting';
import { useTheme } from '@/theme';

import { technicalDetails } from './bug-report';
import { contactError, useSendContactMessage } from './support';
import { MessageField, ReplyAddress, SentScreen, useReplyAddress } from './support-form';

/**
 * A bug report (ADR 0180): what went wrong, up to three screenshots if the user adds any, and the technical
 * details they see and can leave out. It reaches support as a problem, answered as a message is.
 */
export function BugReportScreen({ onBack }: { onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const { radii, spacing } = useTheme();
  const send = useSendContactMessage();
  const reply = useReplyAddress();
  const [message, setMessage] = useState('');
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [withDetails, setWithDetails] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const details = technicalDetails(i18n.language);
  // The picker's copies go once removed or sent, and those left when the screen is left.
  const kept = useRef(screenshots);
  useEffect(() => {
    kept.current = screenshots;
  }, [screenshots]);
  useEffect(() => () => discardPhotos(kept.current), []);

  if (sentTo !== null) {
    return <SentScreen title={t('support.bug.sentTitle')} email={sentTo} onBack={onBack} />;
  }

  const pick = async () => {
    const picked = await pickPhotos('library', MAX_PHOTOS - screenshots.length);
    setScreenshots((current) => [...current, ...picked].slice(0, MAX_PHOTOS));
  };
  const remove = (uri: string) => {
    discardPhotos([uri]);
    setScreenshots((current) => current.filter((kept) => kept !== uri));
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
    let data: string[];
    try {
      data = (await Promise.all(screenshots.map((uri) => preparePhoto(uri)))).map(
        (photo) => photo.data,
      );
    } catch (cause) {
      reportError('Could not prepare the bug report’s screenshots', cause);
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
        ...(data.length ? { screenshots: data } : {}),
      },
      {
        onSuccess: () => {
          discardPhotos(screenshots);
          setScreenshots([]);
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
      {screenshots.map((uri, index) => (
        <Card key={uri} style={[styles.row, { gap: spacing.md }]}>
          <Image
            source={{ uri }}
            accessibilityIgnoresInvertColors
            style={[styles.thumbnail, { borderRadius: radii.sm }]}
          />
          <Text variant="label" style={styles.flex}>
            {t('support.bug.screenshotAdded', { number: index + 1 })}
          </Text>
          <TextLink
            label={t('support.bug.removeScreenshot')}
            tone="muted"
            onPress={() => remove(uri)}
            disabled={busy}
          />
        </Card>
      ))}
      {screenshots.length < MAX_PHOTOS ? (
        <DashedButton
          icon="image"
          tone="muted"
          label={t('support.bug.addScreenshot')}
          onPress={() => void pick()}
          disabled={busy}
        />
      ) : null}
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
