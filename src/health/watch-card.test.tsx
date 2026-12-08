import { fireEvent, render, screen } from '@/test/render';

import { WatchCard } from './watch-card';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const CHART = {
  samples: [100, 120, 140],
  startedAt: new Date('2026-12-07T17:00:00Z'),
  finishedAt: new Date('2026-12-07T17:00:20Z'),
  setTimes: [],
};

it('opens the chart large from the button beside the title', async () => {
  const onExpand = jest.fn();
  await render(
    <WatchCard averageBpm={120} maxBpm={140} source={null} chart={CHART} onExpand={onExpand} />,
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Open the heart rate chart large' }));

  expect(onExpand).toHaveBeenCalled();
});

it('offers no button without a chart to open', async () => {
  await render(<WatchCard averageBpm={120} maxBpm={140} source={null} onExpand={jest.fn()} />);

  expect(screen.queryByRole('button', { name: 'Open the heart rate chart large' })).toBeNull();
});
