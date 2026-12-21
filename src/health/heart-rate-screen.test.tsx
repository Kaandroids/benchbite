import { fireEvent, render, screen } from '@/test/render';
import type { LoggedSet } from '@/history/history';

import { HeartRateScreen } from './heart-rate-screen';
import { readingAt } from './heart-rate-timeline';
import { useMaxHeartRate } from './max-heart-rate';

jest.mock('./max-heart-rate', () => ({ useMaxHeartRate: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const STARTED = new Date('2026-12-07T17:00:00Z');
const FINISHED = new Date('2026-12-07T17:10:00Z');

function set(exercisePosition: number, doneAt: string): LoggedSet {
  return {
    exercisePosition,
    exerciseId: exercisePosition === 0 ? 'bench' : 'fly',
    weightKg: 80,
    reps: 8,
    seconds: null,
    meters: null,
    doneAt: new Date(doneAt),
  };
}

// A sample every 10 seconds for 10 minutes: 100 at rest, 150 in the minute after 17:04.
const SAMPLES = Array.from({ length: 61 }, (_, index) => (index >= 24 && index < 30 ? 150 : 100));

async function renderScreen(sets: LoggedSet[], onClose = jest.fn()) {
  await render(
    <HeartRateScreen
      onClose={onClose}
      subtitle="Push day · Monday, December 7"
      samples={SAMPLES}
      average={110}
      max={152}
      startedAt={STARTED}
      finishedAt={FINISHED}
      sets={sets}
      nameOf={(id) => (id === 'bench' ? 'Bench Press' : 'Cable Fly')}
      valuesOf={() => '80 × 8'}
    />,
  );
}

beforeEach(() => {
  jest.mocked(useMaxHeartRate).mockReturnValue({ data: { bpm: 200, measured: false } } as never);
});

it('marks each set by its number and each exercise by its name', async () => {
  await renderScreen([
    set(0, '2026-12-07T17:04:30Z'),
    set(0, '2026-12-07T17:06:00Z'),
    set(1, '2026-12-07T17:08:00Z'),
  ]);

  expect(screen.getByText('Set 2')).toBeOnTheScreen();
  expect(screen.getAllByText('Set 1')).toHaveLength(2);
  // Under their sets, and in the list by exercise.
  expect(screen.getAllByText('Bench Press')).toHaveLength(2);
  expect(screen.getAllByText('Cable Fly')).toHaveLength(2);
});

it('counts the time in each zone of the highest heart rate', async () => {
  await renderScreen([]);

  expect(
    screen.getByText('Of a highest heart rate of 200 bpm, estimated from your age.'),
  ).toBeOnTheScreen();
  expect(screen.getByText('These are estimates, not medical advice.')).toBeOnTheScreen();
  // 150 is zone 3 of 200 (140–159), for a minute; 100 is zone 1, for 9 minutes.
  expect(screen.getByLabelText('Zone 3, 140–159 beats a minute, 1 minute')).toBeOnTheScreen();
  expect(screen.getByLabelText('Zone 1, 100–119 beats a minute, 9 minutes')).toBeOnTheScreen();
});

it('gives each exercise its heart rate, over its sets and the minute after', async () => {
  await renderScreen([set(0, '2026-12-07T17:04:30Z')]);

  // From 17:03:45, the set's start, to a minute after its end: 6 samples of 150 and 5 of 100.
  expect(
    screen.getByLabelText('Bench Press, 1 set, 127 beats a minute on average, 150 at most'),
  ).toBeOnTheScreen();
});

it('leaves out the exercises without sets', async () => {
  await renderScreen([]);

  expect(screen.queryByText('By exercise')).toBeNull();
  expect(
    screen.getByText(
      'Swipe sideways to move through the workout. Touch and hold, then slide, to read a moment.',
    ),
  ).toBeOnTheScreen();
});

it('closes', async () => {
  const onClose = jest.fn();
  await renderScreen([], onClose);

  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));

  expect(onClose).toHaveBeenCalled();
});

describe('readingAt', () => {
  it('reads the sample nearest to a moment that has one', () => {
    expect(readingAt([100, null, null, 130], 18)).toEqual({ seconds: 30, bpm: 130 });
    expect(readingAt([100, null, null, 130], 12)).toEqual({ seconds: 0, bpm: 100 });
    expect(readingAt([null, null], 10)).toBeNull();
  });
});
