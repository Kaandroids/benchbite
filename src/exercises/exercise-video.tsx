import { useEvent } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import type { ExerciseVideo as Video } from './video';

/**
 * How an exercise goes (ADR 0176): its video, muted and looping, in place of the muscle map. It
 * plays while the screen is in front, again when the app comes back to it, from the phone's cache
 * after the first time, and a tap pauses or plays it. Its poster shows until the first frame, and
 * with Reduce Motion on it waits for a tap. A badge says it was made with AI. `onError` tells the
 * screen to show the map instead.
 */
export function ExerciseVideo({ video, onError }: { video: Video; onError: () => void }) {
  const { t } = useTranslation();
  const { colors, radii } = useTheme();
  const reduceMotion = useReducedMotion();
  const player = useVideoPlayer({ uri: video.video, useCaching: true }, (created) => {
    created.loop = true;
    created.muted = true;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [firstFrame, setFirstFrame] = useState(false);
  // Paused by a tap, which leaving and coming back keeps; Reduce Motion starts paused. A tap goes
  // by this rather than by the player, which is not playing yet while it loads.
  const [paused, setPaused] = useState(reduceMotion);
  // The same, for the effects below, which a tap should not run again.
  const pausedRef = useRef(paused);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (status === 'error') {
      onError();
    }
  }, [status, onError]);

  // Plays only while the screen is in front, so it never runs behind another screen.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      if (!pausedRef.current) {
        player.play();
      }
      return () => {
        focusedRef.current = false;
        player.pause();
      };
    }, [player]),
  );

  // The system pauses it when the app leaves; it plays on when the app comes back to this screen.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && focusedRef.current && !pausedRef.current) {
        player.play();
      }
    });
    return () => subscription.remove();
  }, [player]);

  const toggle = () => {
    if (!paused) {
      player.pause();
      pausedRef.current = true;
      setPaused(true);
    } else {
      player.play();
      pausedRef.current = false;
      setPaused(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('exercise.video')}, ${t('exercise.madeWithAi')}`}
      accessibilityHint={paused ? t('exercise.playVideo') : t('exercise.pauseVideo')}
      onPress={toggle}
      style={[
        styles.frame,
        { borderRadius: radii.lg, borderColor: colors.border, backgroundColor: colors.track },
      ]}
    >
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        onFirstFrameRender={() => setFirstFrame(true)}
      />
      {firstFrame ? null : (
        <Image
          testID="video-poster"
          source={{ uri: video.poster }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      )}
      {!firstFrame && !paused ? (
        <ActivityIndicator style={styles.spinner} size="small" color={colors.textMuted} />
      ) : null}
      {/* Says the video was made with AI (ADR 0220): over it, so it shows while it plays. */}
      <View
        testID="video-ai-badge"
        pointerEvents="none"
        style={[
          styles.badge,
          // About 72 % of the dark, so the frame shows through it and the text stays white.
          { backgroundColor: `${colors.inverseSurface}B8`, borderRadius: radii.full },
        ]}
      >
        <Icon name="sparkles" size={11} color="onInverse" weight="bold" />
        <Text variant="captionStrong" color="onInverse" style={styles.badgeText}>
          {t('exercise.aiBadge')}
        </Text>
      </View>
      {paused ? (
        <View style={styles.center} pointerEvents="none">
          <View style={[styles.play, { backgroundColor: colors.surface }]}>
            <Icon name="play" size={20} color="text" />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const PLAY_SIZE = 48;

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderWidth: 1,
    overflow: 'hidden',
  },
  spinner: {
    position: 'absolute',
    right: 10,
    bottom: 10,
  },
  // Dark and a little see-through, so it reads on any frame and hides little of it.
  badge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 12,
    lineHeight: 16,
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    width: PLAY_SIZE,
    height: PLAY_SIZE,
    borderRadius: PLAY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.9,
  },
});
