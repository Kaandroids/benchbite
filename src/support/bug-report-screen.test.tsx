import { discardPhotos, pickPhotos, preparePhoto } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import { useIsAccount, useUserEmail } from '@/providers/session-provider';
import { fireEvent, render, screen, waitFor } from '@/test/render';

import { BugReportScreen } from './bug-report-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
jest.mock('@/lib/photos', () => ({
  pickPhotos: jest.fn(),
  preparePhoto: jest.fn(),
  discardPhotos: jest.fn(),
}));
jest.mock('@/providers/session-provider', () => ({
  useIsAccount: jest.fn(),
  useUserEmail: jest.fn(),
}));
jest.mock('./bug-report', () => ({
  technicalDetails: (language: string) => ({
    app: '0.1.0 (42)',
    system: 'iOS 26.1',
    device: 'iPhone 18 Pro Max',
    language,
  }),
}));

const invoke = jest.mocked(supabase.functions.invoke);
const onBack = jest.fn();
const DETAILS = {
  app: '0.1.0 (42)',
  system: 'iOS 26.1',
  device: 'iPhone 18 Pro Max',
  language: 'en',
};

const send = () => fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useUserEmail).mockReturnValue('kaan@example.com');
  invoke.mockResolvedValue({ data: { sent: true }, error: null } as never);
  jest.mocked(pickPhotos).mockResolvedValue(['file:///cache/shot.png']);
  jest.mocked(preparePhoto).mockResolvedValue({ mimeType: 'image/jpeg', data: '/9j/shot' });
});

it('sends a problem with the technical details it shows, and says it was sent', async () => {
  await render(<BugReportScreen onBack={onBack} />);
  expect(screen.getByText('0.1.0 (42)\niOS 26.1 · iPhone 18 Pro Max\nen')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText('What went wrong?'), 'The timer kept running.');
  await send();

  await waitFor(() => expect(screen.getByText('Report sent')).toBeOnTheScreen());
  expect(invoke).toHaveBeenCalledWith('contact-support', {
    body: { topic: 'problem', message: 'The timer kept running.', locale: 'en', details: DETAILS },
  });
});

it('leaves the details out when the user turns them off', async () => {
  await render(<BugReportScreen onBack={onBack} />);
  await fireEvent(screen.getByRole('switch'), 'valueChange', false);
  expect(screen.queryByText(/iPhone 18 Pro Max/)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('What went wrong?'), 'Broken');
  await send();

  await waitFor(() => expect(invoke).toHaveBeenCalled());
  expect(invoke.mock.calls[0]![1]).toEqual({
    body: { topic: 'problem', message: 'Broken', locale: 'en' },
  });
});

it('sends a screenshot as a JPEG, and deletes the copy once sent', async () => {
  await render(<BugReportScreen onBack={onBack} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  expect(await screen.findByText('Screenshot 1')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('What went wrong?'), 'See the picture');
  await send();

  await waitFor(() => expect(screen.getByText('Report sent')).toBeOnTheScreen());
  expect(preparePhoto).toHaveBeenCalledWith('file:///cache/shot.png');
  expect(invoke.mock.calls[0]![1]).toEqual({
    body: expect.objectContaining({ screenshots: ['/9j/shot'] }),
  });
  expect(discardPhotos).toHaveBeenCalledWith(['file:///cache/shot.png']);
});

it('removes a screenshot added by mistake', async () => {
  await render(<BugReportScreen onBack={onBack} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Remove' }));
  expect(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' })).toBeOnTheScreen();
  expect(discardPhotos).toHaveBeenCalledWith(['file:///cache/shot.png']);
});

it('says when the screenshot cannot be read, sending nothing', async () => {
  jest.mocked(preparePhoto).mockRejectedValue(new Error('unreadable'));
  await render(<BugReportScreen onBack={onBack} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  await fireEvent.changeText(screen.getByLabelText('What went wrong?'), 'See the picture');
  await send();

  expect(
    await screen.findByText('A screenshot couldn’t be read. Remove it or choose another.'),
  ).toBeOnTheScreen();
  expect(invoke).not.toHaveBeenCalled();
});

it('keeps the screenshot while the report is sent', async () => {
  invoke.mockReturnValue(new Promise(() => {}) as never);
  await render(<BugReportScreen onBack={onBack} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  await fireEvent.changeText(screen.getByLabelText('What went wrong?'), 'See the picture');
  await send();

  await waitFor(() => expect(invoke).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
});

it("deletes the picker's copy when the screen is left", async () => {
  const { unmount } = await render(<BugReportScreen onBack={onBack} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  await screen.findByText('Screenshot 1');
  expect(discardPhotos).not.toHaveBeenCalled();
  await unmount();
  expect(discardPhotos).toHaveBeenCalledWith(['file:///cache/shot.png']);
});

it('takes up to three screenshots, then offers no more', async () => {
  jest
    .mocked(pickPhotos)
    .mockResolvedValueOnce(['file:///cache/a.png', 'file:///cache/b.png'])
    .mockResolvedValueOnce(['file:///cache/c.png']);
  await render(<BugReportScreen onBack={onBack} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  expect(pickPhotos).toHaveBeenLastCalledWith('library', 3);
  expect(await screen.findByText('Screenshot 2')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Add a screenshot (up to 3)' }));
  expect(pickPhotos).toHaveBeenLastCalledWith('library', 1);
  expect(await screen.findByText('Screenshot 3')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Add a screenshot (up to 3)' })).toBeNull();

  await fireEvent.changeText(screen.getByLabelText('What went wrong?'), 'Three pictures');
  await send();
  await waitFor(() => expect(screen.getByText('Report sent')).toBeOnTheScreen());
  expect(invoke.mock.calls[0]![1]).toEqual({
    body: expect.objectContaining({ screenshots: ['/9j/shot', '/9j/shot', '/9j/shot'] }),
  });
});
