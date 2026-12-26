import { act, fireEvent, render, screen, waitFor } from '@/test/render';

import { useFriendProfile, type FriendProfile } from './friend-profile';
import { FriendProfileScreen } from './friend-profile-screen';
import { useFriendAction } from './friends';
import { useReportProfile } from './profile-reports';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));
jest.mock('@/profile/units', () => ({ useWeightUnit: () => ({ data: 'kg' }) }));
jest.mock('./friend-profile', () => ({ useFriendProfile: jest.fn() }));
jest.mock('./profile-reports', () => ({
  ...jest.requireActual<object>('./profile-reports'),
  useReportProfile: jest.fn(),
}));
jest.mock('./friends', () => ({
  ...jest.requireActual<object>('./friends'),
  useFriendAction: jest.fn(),
}));

const block = jest.fn();
const report = jest.fn();
const props = { friendId: 'b', onBack: jest.fn(), onOpenSharing: jest.fn(), onEnded: jest.fn() };
const base: FriendProfile = {
  profile: { userId: 'b', name: 'Ben', username: 'ben', about: 'Marathon soon', photoPath: null },
  sharesWithMe: [],
  streak: null,
  week: null,
  today: null,
  weight: null,
  targets: null,
};

function mock(data: FriendProfile | null) {
  jest.mocked(useFriendProfile).mockReturnValue({ data } as never);
  jest.mocked(useFriendAction).mockReturnValue({ mutate: block } as never);
  jest.mocked(useReportProfile).mockReturnValue({ mutate: report } as never);
}

beforeEach(() => jest.clearAllMocks());

it('shows the profile and says when the friend shares nothing', async () => {
  mock(base);
  await render(<FriendProfileScreen {...props} />);
  expect(screen.getByText('@ben')).toBeTruthy();
  expect(screen.getByText('Marathon soon')).toBeTruthy();
  expect(screen.getByText('Shares nothing with you yet.')).toBeTruthy();
});

it('shows each part the friend shares', async () => {
  mock({
    ...base,
    sharesWithMe: ['workouts', 'records', 'meals', 'body'],
    streak: 12,
    week: [{ day: '2026-12-26', name: 'Pull', minutes: 52 }],
    today: { meals: [{ meal: 'lunch', entries: 3, kcal: null }], waterMl: 1500 },
    weight: { kg: 82.5, on: '2026-12-26' },
  });
  await render(<FriendProfileScreen {...props} />);
  expect(screen.getByText('12-day streak')).toBeTruthy();
  expect(screen.getByText('Workouts: 1 · 52 min')).toBeTruthy();
  expect(screen.getByText('Foods: 3')).toBeTruthy();
  expect(screen.getByText('Water: 1500 ml')).toBeTruthy();
  expect(screen.getByText('82.5 kg')).toBeTruthy();
});

it('says when the person is no longer a friend', async () => {
  mock(null);
  await render(<FriendProfileScreen {...props} />);
  expect(screen.getByText('This person is no longer your friend.')).toBeTruthy();
});

it('blocks from the menu, and leads to what the friend sees', async () => {
  mock(base);
  await render(<FriendProfileScreen {...props} />);
  await fireEvent.press(
    screen.getByRole('button', { name: 'More: what this friend sees, remove, block, report' }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
  expect(block).toHaveBeenCalledWith('b', expect.anything());
  block.mock.calls[0]?.[1]?.onSuccess?.();
  expect(props.onEnded).toHaveBeenCalledWith('blocked');
  await fireEvent.press(screen.getByRole('button', { name: 'What this friend sees' }));
  await waitFor(() => expect(props.onOpenSharing).toHaveBeenCalled());
});

it('reports from the menu, blocking too unless unticked', async () => {
  mock(base);
  await render(<FriendProfileScreen {...props} />);
  await fireEvent.press(
    screen.getByRole('button', { name: 'More: what this friend sees, remove, block, report' }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Report profile' }));
  const send = await screen.findByRole('button', { name: 'Send report' });
  // A reason comes first.
  expect(send).toBeDisabled();
  await fireEvent.press(screen.getByText('Spam or advertising'));
  await fireEvent.press(send);
  expect(report).toHaveBeenCalledWith(
    { userId: 'b', reason: 'spam', block: true },
    expect.anything(),
  );
  report.mock.calls[0]?.[1]?.onSuccess?.();
  await waitFor(() => expect(props.onEnded).toHaveBeenCalledWith('reportedBlocked'));
});

it('thanks the user for a report that blocks no one', async () => {
  mock(base);
  await render(<FriendProfileScreen {...props} />);
  await fireEvent.press(
    screen.getByRole('button', { name: 'More: what this friend sees, remove, block, report' }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Report profile' }));
  await fireEvent.press(await screen.findByText('Offensive photo'));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Also block this person' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
  expect(report).toHaveBeenCalledWith(
    { userId: 'b', reason: 'photo', block: false },
    expect.anything(),
  );
  await act(() => report.mock.calls[0]?.[1]?.onSuccess?.());
  expect(screen.getByText('Thanks, we’ll look at it.')).toBeTruthy();
  expect(props.onEnded).not.toHaveBeenCalled();
});

it('keeps the report sheet open while it sends', async () => {
  mock(base);
  jest.mocked(useReportProfile).mockReturnValue({ mutate: report, isPending: true } as never);
  await render(<FriendProfileScreen {...props} />);
  await fireEvent.press(
    screen.getByRole('button', { name: 'More: what this friend sees, remove, block, report' }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Report profile' }));
  await screen.findByText('What’s wrong with it?');
  await fireEvent.press(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
  expect(screen.getByText('What’s wrong with it?')).toBeTruthy();
});
