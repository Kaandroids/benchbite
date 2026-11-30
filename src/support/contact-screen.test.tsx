import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import { useIsAccount, useUserEmail } from '@/providers/session-provider';
import { fireEvent, render, screen, waitFor } from '@/test/render';

import { ContactScreen } from './contact-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
jest.mock('@/providers/session-provider', () => ({
  useIsAccount: jest.fn(),
  useUserEmail: jest.fn(),
}));

const invoke = jest.mocked(supabase.functions.invoke);
const onBack = jest.fn();

const refusal = (status: number, error: string) =>
  new FunctionsHttpError(new Response(JSON.stringify({ error }), { status }));

const send = () => fireEvent.press(screen.getByRole('button', { name: 'Send' }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useUserEmail).mockReturnValue('kaan@example.com');
  invoke.mockResolvedValue({ data: { sent: true }, error: null } as never);
});

it("sends an account's message with its topic, to be answered at the account's address", async () => {
  await render(<ContactScreen onBack={onBack} />);
  expect(
    screen.getByText(
      'We’ll reply to kaan@example.com. Your message goes with your account and the app’s language.',
    ),
  ).toBeOnTheScreen();
  expect(screen.queryByLabelText('Email')).toBeNull();
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: 'An idea' }));
  expect(screen.getByRole('button', { name: 'An idea' })).toBeSelected();
  await fireEvent.changeText(screen.getByLabelText('Message'), 'A dark watch face.');
  await send();

  await waitFor(() => expect(screen.getByText('Message sent')).toBeOnTheScreen());
  expect(invoke).toHaveBeenCalledWith('contact-support', {
    body: { topic: 'idea', message: 'A dark watch face.', locale: 'en' },
  });
  expect(
    screen.getByText('Thanks! We’ll reply to kaan@example.com, usually within two working days.'),
  ).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(onBack).toHaveBeenCalled();
});

it('asks a guest for an address to reply to', async () => {
  jest.mocked(useIsAccount).mockReturnValue(false);
  jest.mocked(useUserEmail).mockReturnValue(undefined);
  await render(<ContactScreen onBack={onBack} />);
  expect(
    screen.getByText(
      'We’ll reply to this address. Your message goes with your guest profile and the app’s language.',
    ),
  ).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Hello');
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Email'), ' guest@example.com ');
  await send();

  await waitFor(() => expect(screen.getByText('Message sent')).toBeOnTheScreen());
  expect(invoke).toHaveBeenCalledWith('contact-support', {
    body: { topic: 'question', message: 'Hello', locale: 'en', email: 'guest@example.com' },
  });
});

it.each([
  [
    refusal(429, 'too_many_messages'),
    'You’ve sent several messages today already. Write to support@benchbite.com instead.',
  ],
  [
    new FunctionsFetchError(new Error('offline')),
    'You’re offline. Try again once you’re connected.',
  ],
  [
    refusal(503, 'unavailable'),
    'The message couldn’t be sent. Try again later, or write to support@benchbite.com.',
  ],
])('says why a message was not sent, keeping it', async (error, said) => {
  invoke.mockResolvedValue({ data: null, error } as never);
  await render(<ContactScreen onBack={onBack} />);
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Hello');
  await send();

  expect(await screen.findByText(said)).toBeOnTheScreen();
  expect(screen.getByLabelText('Message')).toHaveDisplayValue('Hello');
});
