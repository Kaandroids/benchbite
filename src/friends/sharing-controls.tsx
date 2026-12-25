import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { listDivider } from '@/components/ui/card';
import { ConsentBox } from '@/components/ui/consent-box';
import { IconTile } from '@/components/ui/icon-tile';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { PRIVACY_POLICY_URL } from '@/lib/links';
import { openWebsite } from '@/lib/open-website';
import { useTheme } from '@/theme';

import { ConsentNeededError, SCOPES, useChangeSharing, type ShareScope } from './sharing';

type ScopeRowProps = {
  scope: ShareScope;
  /** The line under the scope's name; its description by default. */
  line?: string;
  value: boolean;
  /** Dims the row and its switch, as calories and macros while meals are off. */
  disabled?: boolean;
  first?: boolean;
  onChange: (shared: boolean) => void;
};

/** A scope in a list, with a switch: a tile and description, or indented under meals. */
export function ScopeRow({
  scope,
  line,
  value,
  disabled = false,
  first = false,
  onChange,
}: ScopeRowProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const info = SCOPES.find((item) => item.scope === scope);
  const icon = info?.icon ?? 'dumbbell';
  const under = info?.under;
  const title = t(`friends.scopes.${scope}.title`);
  const detail = line ?? (under ? undefined : t(`friends.scopes.${scope}.detail`));
  return (
    <View
      style={[
        styles.row,
        { gap: spacing.md, paddingVertical: spacing.md, opacity: disabled ? 0.5 : 1 },
        under ? { paddingLeft: 40 + spacing.md } : null,
        listDivider(first, colors.border),
      ]}
    >
      {under ? null : <IconTile name={icon} size={40} />}
      <View style={styles.text}>
        <Text variant={under ? 'body' : 'label'}>{title}</Text>
        {detail ? (
          <Text variant="caption" color="textMuted">
            {detail}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={(shared) => {
          if (!disabled) onChange(shared);
        }}
      />
    </View>
  );
}

type Change = Parameters<ReturnType<typeof useChangeSharing>['mutate']>[0];

/**
 * Changes what is shared, asking for the consent first when a scope is turned on before it, and
 * making the change once it is given. Renders the consent sheet when it asks.
 */
export function useSharingChanger(onFailed: () => void) {
  const change = useChangeSharing();
  const [pending, setPending] = useState<Change | null>(null);

  const run = (next: Change) =>
    change.mutate(next, {
      onError: (error) => {
        if (error instanceof ConsentNeededError) {
          setPending(next);
        } else {
          onFailed();
        }
      },
    });

  const sheet = pending ? (
    <ConsentSheet
      onAgree={() =>
        change.mutate(
          { kind: 'consent' },
          {
            onSuccess: () => {
              setPending(null);
              run(pending);
            },
            onError: onFailed,
          },
        )
      }
      agreeing={change.isPending}
      onClose={() => setPending(null)}
    />
  ) : null;

  return { run, sheet, busy: change.isPending };
}

type ConsentSheetProps = {
  onAgree: () => void;
  agreeing: boolean;
  onClose: () => void;
};

/** The consent to share health data with friends (#975, screen 16b), asked before the first share. */
export function ConsentSheet({ onAgree, agreeing, onClose }: ConsentSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const [checked, setChecked] = useState(false);
  const health = ['workouts', 'body', 'meals'] as const;
  return (
    <Sheet onClose={onClose}>
      <SheetTitle>{t('friends.consent.title')}</SheetTitle>
      <Text color="textMuted">{t('friends.consent.message')}</Text>
      <View style={{ gap: spacing.sm }}>
        {health.map((scope) => (
          <View key={scope} style={[styles.row, { gap: spacing.md }]}>
            <IconTile
              name={SCOPES.find((item) => item.scope === scope)?.icon ?? 'dumbbell'}
              size={36}
            />
            <Text variant="bodyStrong">{t(`friends.consent.items.${scope}`)}</Text>
          </View>
        ))}
      </View>
      <ConsentBox
        title={t('friends.consent.agree')}
        checked={checked}
        onToggle={() => setChecked((value) => !value)}
        readLabel={t('friends.consent.readPolicy')}
        onRead={() => openWebsite(PRIVACY_POLICY_URL)}
      />
      <View style={{ gap: spacing.md }}>
        <Button
          label={t('friends.consent.confirm')}
          disabled={!checked}
          loading={agreeing}
          onPress={onAgree}
        />
        <Button label={t('friends.consent.notNow')} variant="ghost" onPress={onClose} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: {
    flex: 1,
  },
});
