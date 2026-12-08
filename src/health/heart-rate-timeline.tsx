import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { Text } from '@/components/ui/text';
import { useClockFormat } from '@/i18n/dates';
import { useNumberFormat } from '@/i18n/units';
import { useTheme } from '@/theme';

import { heartRatePaths, heartRateScale } from './heart-rate-chart';
import { SAMPLE_SECONDS } from '@shared/heart_rate';

/** Points for each second of the workout: a minute takes 60, so that a set's band holds its name. */
const POINTS_PER_SECOND = 1;
/** Height of the chart, its line kept below TOP, where the reading of a moment shows. */
const PLOT_HEIGHT = 220;
const TOP = 64;
/** Width of the heart rate axis, which stays while the chart scrolls. */
const AXIS_WIDTH = 36;
/** Height of a set's number under its band, and of the row of exercise names under those. */
const SET_ROW = 22;
const LANE_ROW = 22;
/** How long a touch is held before it reads the chart rather than scrolls it, in milliseconds. */
const HOLD_MS = 280;
/** A label of the time every 5 minutes. */
const TIME_TICK_SECONDS = 300;
const TIP_WIDTH = 184;

/** A set on the chart, in seconds from the start, with what it says. */
export type TimelineBand = {
  start: number;
  end: number;
  /** Under the band, as "Set 3". */
  label: string;
  /** When the band is read, as "Bench Press · Set 3", and its values, as "80 kg × 7". */
  title: string;
  detail: string;
};

/** An exercise's span on the chart, with its name. */
export type TimelineLane = { start: number; end: number; name: string };

type HeartRateTimelineProps = {
  /** The heart rate every 10 seconds from the start, none where nothing measured it. */
  samples: readonly (number | null)[];
  average: number;
  /** The watch's own highest, as the card shows it. */
  max: number;
  startedAt: Date;
  finishedAt: Date;
  bands: readonly TimelineBand[];
  lanes: readonly TimelineLane[];
};

/**
 * A workout's heart rate large (#835): a minute to 60 points, scrolled sideways, with each set as a
 * band under its name. A touch held still reads the moment under it, and its set; a phone has no
 * hover, so a touch that moves at once scrolls instead.
 */
export function HeartRateTimeline({
  samples,
  average,
  max,
  startedAt,
  finishedAt,
  bands,
  lanes,
}: HeartRateTimelineProps) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const { format } = useNumberFormat();
  const clock = useClockFormat();
  const [viewport, setViewport] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);

  const duration = Math.max(1, (finishedAt.getTime() - startedAt.getTime()) / 1000);
  // A short workout fills the card rather than leaving it half empty.
  const width = Math.max(viewport, Math.round(duration * POINTS_PER_SECOND));
  const xOf = (seconds: number) => (seconds / duration) * width;
  const scale = heartRateScale(samples, width, duration * 1000, {
    height: PLOT_HEIGHT,
    top: TOP,
  });
  const { line, area, dots } = heartRatePaths(samples, scale);
  const peak = samples.indexOf(scale.high);
  const hasBands = bands.length > 0;
  const bandHeight = PLOT_HEIGHT + SET_ROW;
  const laneTop = bandHeight + spacing.sm;
  const timeTop = hasBands ? laneTop + LANE_ROW + spacing.sm : PLOT_HEIGHT + spacing.sm;
  const height = timeTop + 16;

  const ticks: number[] = [];
  for (let bpm = Math.ceil((scale.min - 5) / 20) * 20; scale.y(bpm) >= TOP - 8; bpm += 20) {
    if (scale.y(bpm) <= PLOT_HEIGHT) ticks.push(bpm);
  }
  const times: number[] = [];
  for (let at = 0; at + 30 <= duration || at === 0; at += TIME_TICK_SECONDS) times.push(at);

  const read = (x: number) => setCursor(Math.max(0, Math.min(duration, x / (width / duration))));
  const pan = usePanGesture({
    activateAfterLongPress: HOLD_MS,
    runOnJS: true,
    onActivate: (event) => {
      void Haptics.selectionAsync();
      read(event.x);
    },
    onUpdate: (event) => read(event.x),
    onFinalize: () => setCursor(null),
  });

  const reading = cursor === null ? null : readingAt(samples, cursor);
  const band =
    reading === null
      ? null
      : (bands.find((one) => reading.seconds >= one.start && reading.seconds <= one.end) ?? null);

  return (
    <View
      style={styles.row}
      onLayout={(event) => setViewport(event.nativeEvent.layout.width - AXIS_WIDTH)}
    >
      <View style={{ width: AXIS_WIDTH, height }} importantForAccessibility="no-hide-descendants">
        {ticks.map((bpm) => (
          <Text
            key={bpm}
            variant="caption"
            color="textMuted"
            style={[styles.tick, { top: scale.y(bpm) - 9, right: spacing.sm }]}
          >
            {format(bpm)}
          </Text>
        ))}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEnabled={cursor === null}
        style={styles.flex}
      >
        <GestureDetector gesture={pan}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('health.heartRate.chartLabel', {
              low: format(Math.round(scale.min)),
              high: format(Math.round(max)),
              average: format(Math.round(average)),
            })}
            style={{ width, height }}
          >
            {ticks.map((bpm) => (
              <View
                key={bpm}
                style={[
                  styles.gridLine,
                  { top: scale.y(bpm), width, backgroundColor: colors.border },
                ]}
              />
            ))}
            {bands.map((one, index) => {
              const on = band === one;
              return (
                <View
                  // Two sets ticked in the same second share a start.
                  key={index}
                  style={[
                    styles.band,
                    {
                      left: xOf(one.start),
                      width: Math.max(4, xOf(one.end) - xOf(one.start)),
                      height: bandHeight,
                      borderRadius: radii.sm - 2,
                      backgroundColor: on ? colors.snackBackground : colors.track,
                    },
                  ]}
                >
                  <Text
                    variant="captionStrong"
                    color={on ? 'snack' : 'textMuted'}
                    numberOfLines={1}
                    style={styles.bandLabel}
                  >
                    {one.label}
                  </Text>
                </View>
              );
            })}
            <Svg width={width} height={PLOT_HEIGHT} style={StyleSheet.absoluteFill}>
              <Path d={area} fill={colors.snackBackground} fillOpacity={0.7} />
              <Path
                d={line}
                fill="none"
                stroke={colors.snack}
                strokeWidth={2.4}
                strokeLinejoin="round"
              />
              {dots.map(({ cx, cy }) => (
                <Circle key={cx} cx={cx} cy={cy} r={3} fill={colors.snack} />
              ))}
              <Line
                x1={0}
                y1={scale.y(average)}
                x2={width}
                y2={scale.y(average)}
                stroke={colors.textMuted}
                strokeWidth={1.2}
                strokeDasharray="4 4"
              />
              {peak >= 0 ? (
                <Circle cx={scale.x(peak)} cy={scale.y(scale.high)} r={4.5} fill={colors.snack} />
              ) : null}
            </Svg>
            {peak >= 0 ? (
              <Text
                variant="captionStrong"
                color="snack"
                style={[
                  styles.peak,
                  {
                    left: Math.min(Math.max(0, scale.x(peak) - 20), width - 40),
                    top: scale.y(scale.high) - 24,
                  },
                ]}
              >
                {format(Math.round(max))}
              </Text>
            ) : null}
            {lanes.map((lane, index) => (
              <View
                key={index}
                style={[
                  styles.lane,
                  {
                    left: xOf(lane.start),
                    width: Math.max(4, xOf(lane.end) - xOf(lane.start)),
                    top: laneTop,
                    height: LANE_ROW,
                    borderRadius: radii.sm - 2,
                    paddingHorizontal: spacing.sm,
                    backgroundColor: colors.track,
                  },
                ]}
              >
                <Text variant="captionStrong" numberOfLines={1}>
                  {lane.name}
                </Text>
              </View>
            ))}
            {times.map((at) => (
              <Text
                key={at}
                variant="caption"
                color="textMuted"
                style={[styles.time, { top: timeTop, left: Math.max(0, xOf(at) - 22) }]}
              >
                {clock(new Date(startedAt.getTime() + at * 1000))}
              </Text>
            ))}
            {reading ? (
              <>
                <View
                  style={[
                    styles.cursor,
                    {
                      left: xOf(reading.seconds) - 1,
                      top: TOP - spacing.sm,
                      height: PLOT_HEIGHT - TOP + spacing.sm,
                      backgroundColor: colors.text,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.cursorDot,
                    {
                      left: xOf(reading.seconds) - 6,
                      top: scale.y(reading.bpm) - 6,
                      backgroundColor: colors.surface,
                      borderColor: colors.snack,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.tip,
                    {
                      left: Math.max(
                        2,
                        Math.min(width - TIP_WIDTH - 2, xOf(reading.seconds) - TIP_WIDTH / 2),
                      ),
                      borderRadius: radii.md,
                      paddingHorizontal: spacing.md - 2,
                      paddingVertical: spacing.xs + 2,
                      backgroundColor: colors.inverseRaised,
                    },
                  ]}
                >
                  {band ? (
                    <Text variant="captionStrong" color="onInverse">
                      {band.title}
                    </Text>
                  ) : null}
                  <Text variant="caption" color="onInverseMuted">
                    {[
                      clock(new Date(startedAt.getTime() + reading.seconds * 1000)),
                      t('health.heartRate.bpm', { bpm: format(Math.round(reading.bpm)) }),
                      ...(band?.detail ? [band.detail] : []),
                    ].join(' · ')}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </GestureDetector>
      </ScrollView>
    </View>
  );
}

/** The sample nearest to a moment that has one, and when it was, in seconds from the start. */
export function readingAt(
  samples: readonly (number | null)[],
  seconds: number,
): { seconds: number; bpm: number } | null {
  const wanted = seconds / SAMPLE_SECONDS;
  let best = -1;
  samples.forEach((sample, index) => {
    if (sample === null) return;
    if (best < 0 || Math.abs(index - wanted) < Math.abs(best - wanted)) best = index;
  });
  return best < 0 ? null : { seconds: best * SAMPLE_SECONDS, bpm: samples[best]! };
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
  },
  flex: {
    flex: 1,
  },
  tick: {
    position: 'absolute',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    height: StyleSheet.hairlineWidth,
  },
  band: {
    position: 'absolute',
    top: 0,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 2,
  },
  bandLabel: {
    width: 60,
    textAlign: 'center',
  },
  peak: {
    position: 'absolute',
    width: 40,
    textAlign: 'center',
  },
  lane: {
    position: 'absolute',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  time: {
    position: 'absolute',
    width: 44,
    textAlign: 'center',
  },
  cursor: {
    position: 'absolute',
    width: 2,
    borderRadius: 1,
  },
  cursorDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3,
  },
  tip: {
    position: 'absolute',
    top: 0,
    width: TIP_WIDTH,
  },
});
