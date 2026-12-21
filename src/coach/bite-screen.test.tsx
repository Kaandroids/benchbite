import { router } from 'expo-router';
import { AppState } from 'react-native';

import { ACCESS_KEY } from '@/ai/access';
import { reportProblem } from '@/lib/reporting';
import { supabase } from '@/lib/supabase';
import { holdInBackground } from '@/modules/background-time';
import { act, createTestQueryClient, fireEvent, screen, waitFor } from '@/test/render';
import { renderBite } from '@/test/render-bite';

import { BiteScreen } from './bite-screen';
import { lastMessages, useLastThread, useThreadMessages } from './threads';
import { forgetStops } from './use-chat';
import {
  type ChatEvent,
  type ChatRequest,
  ChatRequestError,
  ChatStreamBrokenError,
  streamChat,
} from './chat-stream';

// A new chat by default; the tab bar's opening, without params, is tested on its own.
const NEW_CHAT = { thread: '', fresh: '1' };
let mockParams: { thread?: string; fresh?: string; offer?: string; from?: string } = NEW_CHAT;
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({
  ...jest.requireActual<typeof import('@/providers/session-provider')>(
    '@/providers/session-provider',
  ),
  useUserId: () => 'user-1',
  useIsAccount: () => true,
}));
jest.mock('@/lib/reporting', () => ({
  ...jest.requireActual('@/lib/reporting'),
  reportProblem: jest.fn(),
}));
const mockRelease = jest.fn();
jest.mock('@/modules/background-time', () => ({
  holdInBackground: jest.fn(() => mockRelease),
}));
jest.mock('@/profile/display-name', () => ({ useDisplayName: () => ({ data: 'Sam' }) }));
jest.mock('./threads', () => ({
  ...jest.requireActual('./threads'),
  useThreadMessages: jest.fn(() => ({ data: undefined })),
  useLastThread: jest.fn(() => ({ isPending: false, data: null })),
  lastMessages: jest.fn(),
}));
// A new name for each message sent.
jest.mock('expo-crypto', () => {
  let names = 0;
  return { randomUUID: () => `message-${++names}` };
});
jest.mock('./chat-stream', () => ({
  ...jest.requireActual('./chat-stream'),
  streamChat: jest.fn(),
}));

const ACCESS = [...ACCESS_KEY, 'coach_chat'];

/** Lets ai_access() answer with `reason`, or allow the user. */
function access(reason: string | null = null, resetsAt: string | null = '2026-11-01T00:00:00Z') {
  jest.mocked(supabase.rpc).mockResolvedValue({
    data: { allowed: reason === null, reason, resets_at: resetsAt },
    error: null,
  } as never);
}

/** Lets coach_proposals say where the proposals stand: `status`, for each one asked for. */
function proposalsStand(status: string) {
  jest.mocked(supabase.from).mockReturnValue({
    select: () => ({
      in: (_: string, ids: number[]) =>
        Promise.resolve({
          data: ids.map((id) => ({ id, status, expires_at: '2099-01-01T00:00:00Z' })),
          error: null,
        }),
    }),
  } as never);
}

/** Lets coach_meal_cards say where the meal cards stand: `status`, for each one asked for. */
function mealCardsStand(status: string, kcal: number | null = null) {
  jest.mocked(supabase.from).mockImplementation(
    (table: string) =>
      ({
        select: () => ({
          in: (_: string, ids: number[]) =>
            Promise.resolve({
              data: ids.map((id) =>
                table === 'coach_meal_cards'
                  ? { id, status, kcal }
                  : { id, status: 'pending', expires_at: '2099-01-01T00:00:00Z' },
              ),
              error: null,
            }),
        }),
      }) as never,
  );
}

const MEAL_CARD = {
  id: 51,
  day: '2026-10-30',
  meal: 'lunch' as const,
  items: [
    {
      name: 'Pizza Margherita',
      searchName: 'Pizza Margherita',
      grams: 150,
      confidence: 0.9,
      per100: { kcal: 266, proteinG: 11, carbsG: 33, fatG: 10 },
      estimated: false,
    },
  ],
};

/** A stream the test plays: events sent with `send`, ended with `end`. */
function liveStream() {
  let onEvent: (event: ChatEvent) => void = () => {};
  let end: () => void = () => {};
  let request: ChatRequest | undefined;
  let signal: AbortSignal | undefined;
  jest.mocked(streamChat).mockImplementation((req, listener, abort) => {
    request = req;
    onEvent = listener;
    signal = abort;
    return new Promise<void>((resolve, reject) => {
      end = resolve;
      abort?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  });
  return {
    send: (...events: ChatEvent[]) => act(async () => events.forEach((e) => onEvent(e))),
    end: () => act(async () => end()),
    request: () => request,
    aborted: () => signal?.aborted,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  forgetStops();
  mockParams = NEW_CHAT;
  jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: null } as never);
  // No saved chat unless a test opens one.
  jest.mocked(useThreadMessages).mockReturnValue({ data: undefined } as never);
  access();
});

it('greets the user by name, with questions to ask', async () => {
  await renderBite();

  expect(screen.getByText("Hi Sam, I'm Bite")).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'How was my week?' })).toBeOnTheScreen();
  expect(
    screen.getByText('Bite is an AI coach, not a doctor, and can make mistakes.'),
  ).toBeOnTheScreen();
});

it('asks a suggested question, shows Bite looking it up, then its answer as it comes', async () => {
  const stream = liveStream();
  await renderBite();

  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

  expect(stream.request()).toMatchObject({ message: 'How was my week?', language: 'en' });
  expect(stream.request()?.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(screen.getByText('How was my week?')).toBeOnTheScreen();
  expect(screen.getByLabelText('Bite is thinking')).toBeOnTheScreen();

  await stream.send({ event: 'tool_start', name: 'get_week_summary' });
  expect(screen.getByText('Looking at your week…')).toBeOnTheScreen();

  await stream.send(
    { event: 'tool_end', name: 'get_week_summary' },
    { event: 'expression', expression: 'happy' },
    { event: 'text', text: 'A strong ' },
    { event: 'text', text: 'week!' },
  );
  expect(screen.getByText('A strong week!')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Stop' })).toBeOnTheScreen();

  await stream.send({ event: 'done', threadId: 7, messageId: 9 });
  await stream.end();
  // Empty again, the composer offers the mic.
  expect(screen.getByRole('button', { name: 'Hold to talk' })).toBeOnTheScreen();
});

it('holds time in the background while the answer comes, and gives it back once it ended', async () => {
  const stream = liveStream();
  await renderBite();

  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  expect(holdInBackground).toHaveBeenCalledWith('Bite answers');
  expect(mockRelease).not.toHaveBeenCalled();

  await stream.send({ event: 'text', text: 'Good.' }, { event: 'done', threadId: 7, messageId: 9 });
  await stream.end();
  expect(mockRelease).toHaveBeenCalledTimes(1);
});

it('goes on in the same thread with the next message', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'text', text: 'Good.' }, { event: 'done', threadId: 7, messageId: 9 });
  await stream.end();

  await fireEvent.changeText(screen.getByLabelText('Message'), 'And today?');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));

  expect(stream.request()).toMatchObject({ message: 'And today?', threadId: 7 });
});

it('stops an answer, keeping what came of it', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'text', text: 'Your week was' });

  await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));

  expect(stream.aborted()).toBe(true);
  expect(screen.getByText('Your week was')).toBeOnTheScreen();
  expect(screen.queryByText(/couldn't answer/)).toBeNull();
});

describe('a message sent right after a stop', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick'] }));
  afterEach(() => jest.useRealTimers());

  /** Stops an answer, then sends 'And today?', which the server refuses as one at a time. */
  async function refusedAfterStop() {
    const stream = liveStream();
    await renderBite();
    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await stream.send({ event: 'text', text: 'Your week was' });
    await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));
    await fireEvent.changeText(screen.getByLabelText('Message'), 'And today?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await stream.send({ event: 'error', reason: 'call_in_progress' });
    await stream.end();
    return stream;
  }

  it('is sent again once the stopped answer let its place go', async () => {
    const stream = await refusedAfterStop();

    await act(() => jest.advanceTimersByTime(1500));
    await stream.send({ event: 'text', text: 'Today you rest.' });
    await stream.end();

    expect(streamChat).toHaveBeenCalledTimes(3);
    expect(stream.request()).toMatchObject({ message: 'And today?' });
    expect(screen.getByText('Today you rest.')).toBeOnTheScreen();
    expect(screen.queryByText(/still on your last message/)).toBeNull();
  });

  it('is sent again a few times while the place is still taken', async () => {
    const stream = await refusedAfterStop();

    await act(() => jest.advanceTimersByTime(1500));
    await stream.send({ event: 'error', reason: 'call_in_progress' });
    await stream.end();
    await act(() => jest.advanceTimersByTime(1500));
    await stream.send({ event: 'text', text: 'Today you rest.' });
    await stream.end();

    expect(streamChat).toHaveBeenCalledTimes(4);
    expect(screen.getByText('Today you rest.')).toBeOnTheScreen();
  });

  it('says the place is taken once it was sent again three times', async () => {
    const stream = await refusedAfterStop();

    for (let retry = 0; retry < 3; retry++) {
      await act(() => jest.advanceTimersByTime(1500));
      await stream.send({ event: 'error', reason: 'call_in_progress' });
      await stream.end();
    }

    // The stopped answer, the message, and three retries.
    expect(streamChat).toHaveBeenCalledTimes(5);
    expect(screen.getByText(/still on your last message/)).toBeOnTheScreen();
  });

  it('is not sent again when it is refused long after the stop', async () => {
    const stream = liveStream();
    await renderBite();
    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await stream.send({ event: 'text', text: 'Your week was' });
    await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));
    await act(() => jest.advanceTimersByTime(8_000));
    await fireEvent.changeText(screen.getByLabelText('Message'), 'And today?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await stream.send({ event: 'error', reason: 'call_in_progress' });
    await stream.end();
    await act(() => jest.advanceTimersByTime(1500));

    expect(streamChat).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/still on your last message/)).toBeOnTheScreen();
  });

  it('waits for the place of an answer whose chat was left for another', async () => {
    const stream = liveStream();
    const left = await renderBite();
    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await waitFor(() => expect(streamChat).toHaveBeenCalled());
    // Left while Bite is still thinking, which stops its answer.
    await act(async () => left.unmount());
    expect(stream.aborted()).toBe(true);

    await renderBite();
    await fireEvent.changeText(screen.getByLabelText('Message'), 'And today?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await stream.send({ event: 'error', reason: 'call_in_progress' });
    await stream.end();
    await act(() => jest.advanceTimersByTime(1500));
    await stream.send({ event: 'text', text: 'Today you rest.' });
    await stream.end();

    expect(streamChat).toHaveBeenCalledTimes(3);
    expect(screen.getByText('Today you rest.')).toBeOnTheScreen();
    expect(screen.queryByText(/still on your last message/)).toBeNull();
  });

  it('is not sent again when it is stopped meanwhile', async () => {
    await refusedAfterStop();

    await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));
    await act(() => jest.advanceTimersByTime(1500));

    expect(streamChat).toHaveBeenCalledTimes(2);
  });
});

it('says so when Bite could not answer', async () => {
  jest.mocked(streamChat).mockRejectedValue(new Error('offline'));
  await renderBite();

  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

  expect(await screen.findByText("Bite couldn't answer just now. Try again.")).toBeOnTheScreen();
  expect(screen.queryByLabelText('Bite is thinking')).toBeNull();
});

describe('an answer that broke off', () => {
  const QUESTION = {
    id: 'stored-9',
    role: 'user' as const,
    text: 'How was my week?',
    createdAt: new Date(Date.now() + 60_000),
  };
  const KEPT = [
    QUESTION,
    {
      id: 'stored-10',
      role: 'bite' as const,
      text: 'A strong week!',
      createdAt: QUESTION.createdAt,
    },
  ];

  /** A stream that begins thread 41, then breaks off, as iOS breaks a suspended app's. */
  function breaksOff() {
    jest.mocked(streamChat).mockImplementation(async (_, onEvent) => {
      await act(async () => onEvent({ event: 'thread', threadId: 41 }));
      throw new ChatStreamBrokenError();
    });
  }

  it('shows the answer Bite kept meanwhile, without a failure', async () => {
    breaksOff();
    jest.mocked(lastMessages).mockResolvedValueOnce(KEPT);
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

    expect(await screen.findByText('A strong week!')).toBeOnTheScreen();
    expect(lastMessages).toHaveBeenCalledWith(41);
    expect(reportProblem).toHaveBeenCalledWith('Bite’s answer broke off', {
      background: false,
      kept: true,
      stopped: false,
    });
    expect(screen.queryByText("Bite couldn't answer just now. Try again.")).toBeNull();
    expect(screen.queryByLabelText('Bite is thinking')).toBeNull();
  });

  it('says so when Bite kept no answer', async () => {
    breaksOff();
    jest.mocked(lastMessages).mockResolvedValueOnce([QUESTION]);
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

    expect(await screen.findByText("Bite couldn't answer just now. Try again.")).toBeOnTheScreen();
  });

  it('reads the thread for an answer whose stream closed before its end', async () => {
    jest.mocked(streamChat).mockImplementation(async (_, onEvent) => {
      await act(async () => onEvent({ event: 'thread', threadId: 41 }));
    });
    jest.mocked(lastMessages).mockResolvedValueOnce(KEPT);
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

    expect(await screen.findByText('A strong week!')).toBeOnTheScreen();
  });

  it('reads the thread for a request that failed while the app was away', async () => {
    let change: (state: string) => void = () => {};
    jest.mocked(AppState.addEventListener).mockImplementationOnce((_, listener) => {
      change = listener as never;
      return { remove: jest.fn() } as never;
    });
    jest.mocked(streamChat).mockImplementation(async (_, onEvent) => {
      await act(async () => onEvent({ event: 'thread', threadId: 41 }));
      change('background');
      throw new Error('The network connection was lost.');
    });
    jest.mocked(lastMessages).mockResolvedValueOnce(KEPT);
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

    expect(await screen.findByText('A strong week!')).toBeOnTheScreen();
    expect(reportProblem).toHaveBeenCalledWith('Bite’s answer broke off', {
      background: true,
      kept: true,
      stopped: false,
    });
  });

  it('shows the failure at once when the connection fails after coach-chat ended the answer', async () => {
    jest.mocked(streamChat).mockImplementation(async (_, onEvent) => {
      await act(async () => onEvent({ event: 'error', reason: 'unavailable' }));
      throw new ChatStreamBrokenError();
    });
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

    expect(await screen.findByText("Bite couldn't answer just now. Try again.")).toBeOnTheScreen();
    expect(lastMessages).not.toHaveBeenCalled();
    expect(reportProblem).not.toHaveBeenCalled();
  });

  it('stops waiting for the answer on Stop, as an answer stopped', async () => {
    breaksOff();
    jest.mocked(lastMessages).mockResolvedValue([]);
    await renderBite();
    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await waitFor(() => expect(lastMessages).toHaveBeenCalled());

    await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));

    await waitFor(() => expect(screen.queryByLabelText('Bite is thinking')).toBeNull());
    expect(screen.queryByText("Bite couldn't answer just now. Try again.")).toBeNull();
    expect(reportProblem).toHaveBeenCalledWith('Bite’s answer broke off', {
      background: false,
      kept: false,
      stopped: true,
    });
  });
});

it('shows why the user cannot chat in place of the composer', async () => {
  access('limit_reached');
  await renderBite();

  expect(await screen.findByText("You've used up Bite for now")).toBeOnTheScreen();
  expect(screen.getByText(/I'm back on November 1/)).toBeOnTheScreen();
  expect(screen.queryByLabelText('Message')).toBeNull();
  expect(screen.queryByRole('button', { name: 'How was my week?' })).toBeNull();
});

// In the hour a plan lasts past its period, nothing opens again until it is renewed (#683).
it('says Bite is back once the plan renews when its use is up with no day to reopen', async () => {
  access('limit_reached', null);
  await renderBite();

  expect(await screen.findByText("You've used up Bite for now")).toBeOnTheScreen();
  expect(screen.getByText(/I'll be back as soon as your plan renews/)).toBeOnTheScreen();
  expect(screen.queryByText(/I'm back on/)).toBeNull();
});

it('says Bite is taking a break, without numbers, once the AI spend of all users is used up', async () => {
  access('service_paused');
  await renderBite();

  expect(await screen.findByText('Bite is taking a short break')).toBeOnTheScreen();
  expect(
    screen.getByText("I'll be back soon. Your plan, meals and workouts keep working as usual."),
  ).toBeOnTheScreen();
  expect(screen.queryByLabelText('Message')).toBeNull();
});

it('shows what premium adds to a user without a plan or a chat', async () => {
  access('plan_required');
  await renderBite();

  expect(await screen.findByText('Talk to Bite')).toBeOnTheScreen();
  expect(screen.getByText('Plans your week')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Message')).toBeNull();
});

it('asks for the AI consent before a chat, and opens the chat once given', async () => {
  access('consent_required');
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as never);
  await renderBite();

  expect(await screen.findByText('Bite runs on AI')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Message')).toBeNull();
  const agree = screen.getByRole('checkbox', {
    name: 'I agree that Benchbite sends this health data to Google for these features.',
  });
  await fireEvent.press(agree);
  access();
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

  expect(insert).toHaveBeenCalledWith({ consent_version: '2026-11-18' });
  expect(await screen.findByLabelText('Message')).toBeOnTheScreen();
});

it('opens the composer again once the user consents from a refusal in the chat', async () => {
  // The read of access failed, so the chat opened and the server refused the message.
  jest.mocked(supabase.rpc).mockRejectedValue(new Error('offline'));
  const queryClient = createTestQueryClient();
  const stream = liveStream();
  await renderBite({ queryClient });
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  access('consent_required');
  await stream.send({ event: 'error', reason: 'consent_required' });
  await stream.end();

  expect(await screen.findByText('Bite needs your OK')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Message')).toBeNull();

  access();
  await act(() => queryClient.invalidateQueries({ queryKey: ACCESS_KEY }));

  expect(await screen.findByLabelText('Message')).toBeOnTheScreen();
  expect(screen.queryByText('Bite needs your OK')).toBeNull();
});

it('leaves without the AI consent on Not now', async () => {
  access('consent_required');
  await renderBite();

  await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));

  expect(router.back).toHaveBeenCalled();
});

it('shows a guest what premium adds', async () => {
  access('account_required');
  await renderBite();

  expect(await screen.findByText('Talk to Bite')).toBeOnTheScreen();
});

it('lets a user without a plan read a chat, with a way to premium to go on', async () => {
  mockParams = { thread: '7', fresh: '' };
  access('plan_required');
  jest.mocked(useThreadMessages).mockReturnValue({
    data: {
      title: 'Lunch',
      messages: [{ id: '1', role: 'user', text: 'Can you plan my week?' }],
    },
    isFetchedAfterMount: true,
  } as never);
  await renderBite();

  expect(await screen.findByText('Can you plan my week?')).toBeOnTheScreen();
  expect(screen.getByText('Chat with Bite comes with premium')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Message')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Get premium' }));

  expect(router.push).toHaveBeenCalledWith('/premium');
});

describe('reporting an answer', () => {
  /** Lets coach_answer_reports take a report. */
  function reportsTaken() {
    const insert = jest.fn().mockResolvedValue({ error: null });
    jest.mocked(supabase.from).mockReturnValue({ insert } as never);
    return insert;
  }

  it('is offered once the answer has ended and is kept, and thanks the user once sent', async () => {
    const insert = reportsTaken();
    const stream = liveStream();
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await stream.send({ event: 'text', text: 'A strong week!' });
    expect(screen.queryByRole('button', { name: 'Report this answer' })).toBeNull();

    await stream.send({ event: 'done', threadId: 7, messageId: 9 });
    await stream.end();
    await fireEvent.press(screen.getByRole('button', { name: 'Report this answer' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Harmful or unsafe' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

    expect(insert).toHaveBeenCalledWith({ message_id: 9, reason: 'harmful' });
    expect(await screen.findByText("Thanks, we'll look at it.")).toBeOnTheScreen();
    expect(screen.queryByText("What's wrong with this answer?")).toBeNull();
  });

  it('is not offered on an answer that was not kept', async () => {
    const stream = liveStream();
    await renderBite();

    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await stream.send({ event: 'text', text: 'A strong week!' });
    await stream.end();

    expect(screen.getByText('A strong week!')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Report this answer' })).toBeNull();
  });

  it("is offered in a chat only to read, on Bite's answers alone", async () => {
    const insert = reportsTaken();
    mockParams = { thread: '7', fresh: '' };
    access('plan_required');
    jest.mocked(useThreadMessages).mockReturnValue({
      data: {
        title: 'Lunch',
        messages: [
          { id: 'stored-40', role: 'user', text: 'Can you plan my week?' },
          { id: 'stored-41', storedId: 41, role: 'bite', text: 'Sure.' },
        ],
      },
      isFetchedAfterMount: true,
    } as never);
    await renderBite();

    expect(await screen.findByText('Sure.')).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Report this answer' })).toHaveLength(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Report this answer' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Something else' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

    expect(insert).toHaveBeenCalledWith({ message_id: 41, reason: 'other' });
  });
});

it('reads older messages once the user scrolls up near the top, and puts them first', async () => {
  mockParams = { thread: '7', fresh: '' };
  jest.mocked(useThreadMessages).mockReturnValue({
    data: {
      title: 'Lunch',
      messages: [
        { id: 'stored-40', role: 'user', text: 'And tomorrow?' },
        { id: 'stored-41', role: 'bite', text: 'Rest day.' },
      ],
      older: { threadId: 7, before: 40 },
    },
    isFetchedAfterMount: true,
  } as never);
  // The page before message 40, latest first as the database gives it.
  const page = {
    data: [
      {
        id: 39,
        role: 'bite',
        content: [{ type: 'text', text: 'Legs today.' }],
        expression: null,
        interrupted: null,
        created_at: '2026-11-14T08:01:00Z',
      },
      {
        id: 38,
        role: 'user',
        content: [{ type: 'text', text: 'What do I train today?' }],
        expression: null,
        interrupted: null,
        created_at: '2026-11-14T08:00:00Z',
      },
    ],
    error: null,
  };
  const query: Record<string, jest.Mock> = {};
  for (const name of ['select', 'eq', 'lt', 'order', 'in']) query[name] = jest.fn(() => query);
  query.limit = jest.fn(() => Promise.resolve(page));
  jest.mocked(supabase.from).mockReturnValue(query as never);
  await renderBite();
  await screen.findByText('Rest day.');

  const scroll = screen.getByTestId('bite-chat');
  // Opening at the top reads nothing: only the user scrolling up does.
  await fireEvent.scroll(scroll, {
    nativeEvent: {
      contentOffset: { y: 0 },
      layoutMeasurement: { height: 600 },
      contentSize: { height: 2000 },
    },
  });
  expect(query.lt).not.toHaveBeenCalled();

  await fireEvent(scroll, 'scrollBeginDrag');
  await fireEvent.scroll(scroll, {
    nativeEvent: {
      contentOffset: { y: 100 },
      layoutMeasurement: { height: 600 },
      contentSize: { height: 2000 },
    },
  });

  expect(await screen.findByText('What do I train today?')).toBeOnTheScreen();
  expect(query.lt).toHaveBeenCalledWith('id', 40);
  const texts = screen.getAllByText(/today|tomorrow|Rest day/).map((node) => node.props.children);
  expect(texts).toEqual(['What do I train today?', 'Legs today.', 'And tomorrow?', 'Rest day.']);
});

it('offers to read older messages again when they could not be read', async () => {
  mockParams = { thread: '7', fresh: '' };
  jest.mocked(useThreadMessages).mockReturnValue({
    data: {
      title: 'Lunch',
      messages: [
        { id: 'stored-40', role: 'user', text: 'And tomorrow?' },
        { id: 'stored-41', role: 'bite', text: 'Rest day.' },
      ],
      older: { threadId: 7, before: 40 },
    },
    isFetchedAfterMount: true,
  } as never);
  const older = {
    data: [
      {
        id: 39,
        role: 'user',
        content: [{ type: 'text', text: 'What do I train today?' }],
        expression: null,
        interrupted: null,
        created_at: '2026-11-14T08:00:00Z',
      },
    ],
    error: null,
  };
  const query: Record<string, jest.Mock> = {};
  for (const name of ['select', 'eq', 'lt', 'order', 'in']) query[name] = jest.fn(() => query);
  query.limit = jest
    .fn()
    .mockResolvedValueOnce({ data: null, error: new Error('offline') })
    .mockResolvedValue(older);
  jest.mocked(supabase.from).mockReturnValue(query as never);
  await renderBite();
  await screen.findByText('Rest day.');

  const scroll = screen.getByTestId('bite-chat');
  await fireEvent(scroll, 'scrollBeginDrag');
  await fireEvent.scroll(scroll, {
    nativeEvent: {
      contentOffset: { y: 100 },
      layoutMeasurement: { height: 600 },
      contentSize: { height: 2000 },
    },
  });

  await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('What do I train today?')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it('opens the last chat of a user without a plan however old it is', async () => {
  mockParams = {};
  access('plan_required');
  jest.mocked(useLastThread).mockReturnValue({
    isPending: false,
    data: { id: 7, lastMessageAt: new Date(2020, 0, 1) },
  } as never);
  await renderBite();

  await waitFor(() =>
    expect(router.setParams).toHaveBeenCalledWith({ thread: '7', fresh: '', offer: '' }),
  );
});

it('keeps a new chat open when the plan ends under it, locking its composer', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  access('plan_required');
  await stream.send({ event: 'text', text: 'Good.' }, { event: 'done', threadId: 7, messageId: 9 });
  await stream.end();

  expect(await screen.findByText('Chat with Bite comes with premium')).toBeOnTheScreen();
  expect(screen.getByText('How was my week?')).toBeOnTheScreen();
  expect(screen.queryByText('Talk to Bite')).toBeNull();
});

it('reads access again before it decides, as what is cached may be from before the plan', async () => {
  mockParams = {};
  access('plan_required');
  jest.mocked(useLastThread).mockReturnValue({
    isPending: false,
    data: { id: 7, lastMessageAt: new Date(2020, 0, 1) },
  } as never);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(ACCESS, {});
  await queryClient.invalidateQueries({ queryKey: ACCESS });
  await renderBite({ queryClient });

  await waitFor(() =>
    expect(router.setParams).toHaveBeenCalledWith({ thread: '7', fresh: '', offer: '' }),
  );
  expect(router.setParams).toHaveBeenCalledTimes(1);
});

it('offers to try again a chat that could not be read, not premium', async () => {
  mockParams = { thread: '7', fresh: '' };
  access('plan_required');
  jest.mocked(useThreadMessages).mockReturnValue({
    data: undefined,
    isError: true,
    isFetchedAfterMount: true,
  } as never);
  await renderBite();

  expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  expect(screen.queryByText('Talk to Bite')).toBeNull();
});

it('offers to try again a last chat that could not be read, not premium', async () => {
  mockParams = {};
  access('plan_required');
  jest.mocked(useLastThread).mockReturnValue({
    isPending: false,
    isError: true,
    data: undefined,
  } as never);
  await renderBite();

  expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  expect(router.setParams).not.toHaveBeenCalled();
});

it('opens the last chat left when a user without a plan deleted the open one', async () => {
  mockParams = { thread: '7', fresh: '' };
  access('plan_required');
  jest.mocked(useThreadMessages).mockReturnValue({
    data: null,
    isFetchedAfterMount: true,
  } as never);
  await renderBite();

  await waitFor(() =>
    expect(router.setParams).toHaveBeenCalledWith({ thread: '', fresh: '', offer: '' }),
  );
  expect(screen.queryByText('Talk to Bite')).toBeNull();
});

it('shows a refusal that comes with an answer', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

  await stream.send({ event: 'error', reason: 'limit_reached' });
  await stream.end();

  expect(screen.getByText("You've used up Bite for now")).toBeOnTheScreen();
});

it('closes', async () => {
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(router.back).toHaveBeenCalled();
});

it('goes on in the thread of an answer that was stopped', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'thread', threadId: 7 }, { event: 'text', text: 'Your week' });
  await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));

  await fireEvent.changeText(screen.getByLabelText('Message'), 'And today?');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));

  expect(stream.request()).toMatchObject({ message: 'And today?', threadId: 7 });
});

it('shows a lookup Bite makes after it started writing', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));

  await stream.send(
    { event: 'text', text: 'Let me check.' },
    { event: 'tool_start', name: 'get_records' },
  );

  expect(screen.getByText('Let me check.')).toBeOnTheScreen();
  expect(screen.getByText('Checking your records…')).toBeOnTheScreen();
});

it('says an answer was stopped, under what came of it', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'text', text: 'Your week' });

  await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));

  expect(screen.getByText('Stopped')).toBeOnTheScreen();
});

it('says a question was not answered, and asks it again', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));

  expect(screen.getByText('Not answered')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Ask again' }));

  expect(streamChat).toHaveBeenCalledTimes(2);
  expect(stream.request()).toMatchObject({ message: 'How was my week?' });
  // With the name it was sent with, which gets it the answer kept for it, if one was (#829).
  const [first, again] = jest.mocked(streamChat).mock.calls.map(([request]) => request.messageKey);
  expect(again).toBe(first);
  // It moves down, to be answered there, rather than staying unanswered above.
  expect(screen.getAllByText('How was my week?')).toHaveLength(1);
  expect(screen.queryByText('Not answered')).toBeNull();
});

it('says an answer was cut off, and tries the question again', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'text', text: 'Your week' },
    { event: 'error', reason: 'unavailable' },
  );
  await stream.end();

  expect(screen.getByText('Cut off')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

  expect(streamChat).toHaveBeenCalledTimes(2);
  const [first, again] = jest.mocked(streamChat).mock.calls.map(([request]) => request.messageKey);
  expect(first).toMatch(/^message-/);
  expect(again).toBe(first);
});

it('sends each new message with a name of its own', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'done', threadId: 7, messageId: 9 });
  await stream.end();
  await fireEvent.changeText(screen.getByLabelText('Message'), 'How was my week?');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));

  const [first, second] = jest.mocked(streamChat).mock.calls.map(([request]) => request.messageKey);
  expect(second).not.toBe(first);
});

it('offers to try again an answer the model broke off, but not one cut at its limit', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'text', text: 'Your week' },
    { event: 'done', threadId: 7, messageId: 9, interrupted: 'cut' },
  );
  await stream.end();

  expect(screen.getByText('Cut off')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();

  await fireEvent.changeText(screen.getByLabelText('Message'), 'And today?');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await stream.send(
    { event: 'text', text: 'Today' },
    { event: 'done', threadId: 7, messageId: 11, interrupted: 'failed', reason: 'unavailable' },
  );
  await stream.end();

  expect(screen.getByText("Bite couldn't answer just now. Try again.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(stream.request()?.message).toBe('And today?');
});

it('says why an answer was refused after it began', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'text', text: 'Let me check.' },
    {
      event: 'done',
      threadId: 7,
      messageId: 9,
      interrupted: 'refused',
      reason: 'call_in_progress',
    },
  );
  await stream.end();

  expect(screen.getByText('Cut off')).toBeOnTheScreen();
  expect(
    screen.getByText('Bite is still on your last message. Try again in a moment.'),
  ).toBeOnTheScreen();
});

it('keeps an answer that is only a proposal, rather than offering to ask again', async () => {
  proposalsStand('pending');
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    {
      event: 'proposal',
      proposal: {
        kind: 'targets',
        id: 42,
        to: { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 },
      },
    },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();

  expect(screen.queryByRole('button', { name: 'Ask again' })).toBeNull();
  expect(screen.queryByText(/couldn't answer/)).toBeNull();
  // Its card, to apply or keep.
  expect(screen.getByText('Daily targets')).toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: 'Apply' })).toBeEnabled();
});

it('shows a note Bite kept as a line, though Bite said nothing with it', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    {
      event: 'note',
      note: { id: 3, action: 'saved', category: 'allergy', text: 'Allergic to kiwi' },
    },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();

  expect(screen.queryByRole('button', { name: 'Ask again' })).toBeNull();
  expect(screen.getByText('Saved to notebook: Allergic to kiwi')).toBeOnTheScreen();
  // Its View, as the top bar's button, opens the notebook.
  await fireEvent.press(screen.getByRole('button', { name: 'Open the notebook' }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/bite/notebook',
    params: { current: '7' },
  });
});

it('offers no way to the notebook in a chat opened from it, which it goes back to', async () => {
  mockParams = { ...NEW_CHAT, from: 'notebook' };
  await renderBite();
  expect(screen.queryByRole('button', { name: "Bite's notebook" })).toBeNull();
  expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
});

/**
 * Lets coach_notes say each note asked about waits until the user answers, and keep the answer,
 * as the table does.
 */
function notesAsked() {
  const answers = { update: jest.fn(), delete: jest.fn() };
  const saved = new Set<number>();
  const removed = new Set<number>();
  jest.mocked(supabase.from).mockImplementation(
    () =>
      ({
        select: () => ({
          in: (_: string, ids: number[]) =>
            Promise.resolve({
              data: ids
                .filter((id) => !removed.has(id))
                .map((id) => ({ id, asked: !saved.has(id) })),
              error: null,
            }),
        }),
        update: (values: unknown) => ({
          eq: (_: string, id: number) => {
            answers.update(id, values);
            saved.add(id);
            return Promise.resolve({ error: null });
          },
        }),
        delete: () => ({
          eq: (_: string, id: number) => {
            answers.delete(id);
            removed.add(id);
            return Promise.resolve({ error: null });
          },
        }),
      }) as never,
  );
  return answers;
}

const ASKED = { id: 4, action: 'asked' as const, category: 'food' as const, text: 'Vegetarian' };

it('asks whether to keep a note, saves it with a tap, then shows it saved', async () => {
  const answers = notesAsked();
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'note', note: ASKED },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();

  expect(await screen.findByText('Remember this?')).toBeOnTheScreen();
  expect(screen.getByText('Food: Vegetarian')).toBeOnTheScreen();
  await fireEvent.press(await screen.findByRole('button', { name: 'Save to notebook' }));
  expect(answers.update).toHaveBeenCalledWith(4, { asked: false });
  expect(await screen.findByText('Saved to notebook: Vegetarian')).toBeOnTheScreen();
});

it('still asks about a note whose state could not be read', async () => {
  jest.mocked(supabase.from).mockReturnValue({
    select: () => ({
      in: () => Promise.resolve({ data: null, error: { message: 'offline' } }),
    }),
  } as never);
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'note', note: ASKED },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();

  await waitFor(() => expect(screen.getByRole('button', { name: 'Not now' })).toBeEnabled());
  expect(screen.getByText('Remember this?')).toBeOnTheScreen();
});

it('removes a note asked about with Not now, and its card', async () => {
  const answers = notesAsked();
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'note', note: ASKED },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();

  await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
  expect(answers.delete).toHaveBeenCalledWith(4);
  await waitFor(() => expect(screen.queryByText('Remember this?')).toBeNull());
});

it('shows a meal Bite estimated as its card, though Bite said nothing with it', async () => {
  mealCardsStand('pending');
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'meal_card', mealCard: MEAL_CARD },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();

  expect(screen.queryByRole('button', { name: 'Ask again' })).toBeNull();
  expect(screen.getByText('Estimate · high confidence')).toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: 'Add' })).toBeEnabled();
});

/** Lets coach_meal_cards answer `pending` for each card, while coach_proposals never answers. */
function proposalsNeverLoad() {
  jest.mocked(supabase.from).mockImplementation(
    (table: string) =>
      ({
        select: () => ({
          in: (_: string, ids: number[]) =>
            table === 'coach_meal_cards'
              ? Promise.resolve({
                  data: ids.map((id) => ({ id, status: 'pending', kcal: null })),
                  error: null,
                })
              : new Promise(() => {}),
        }),
      }) as never,
  );
}

it('keeps the conversation on the screen while a new card loads where it stands', async () => {
  jest.mocked(supabase.from).mockReturnValue({
    select: () => ({ in: () => new Promise(() => {}) }),
  } as never);
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'text', text: 'A Margherita!' },
    { event: 'meal_card', mealCard: MEAL_CARD },
  );

  expect(screen.getByText('How was my week?')).toBeOnTheScreen();
  expect(screen.getByText('A Margherita!')).toBeOnTheScreen();
  expect(screen.getByText('Estimate · high confidence')).toBeOnTheScreen();
});

it("keeps the grams a meal card's Edit changed when Bite proposes after it", async () => {
  proposalsNeverLoad();
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'meal_card', mealCard: MEAL_CARD },
    { event: 'done', threadId: 7, messageId: 9 },
  );
  await stream.end();
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit' }));
  await fireEvent.changeText(screen.getByLabelText('Grams'), '100');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

  const next = liveStream();
  await fireEvent.changeText(screen.getByLabelText('Message'), 'And the targets?');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await next.send(
    {
      event: 'proposal',
      proposal: {
        kind: 'targets',
        id: 42,
        to: { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 },
      },
    },
    { event: 'done', threadId: 7, messageId: 11 },
  );
  await next.end();
  await fireEvent.press(screen.getByRole('button', { name: 'Add' }));

  expect(supabase.rpc).toHaveBeenCalledWith('log_coach_meal_card', { card_id: 51, grams: [100] });
});

it('opens a saved chat on its meal cards as they stand now', async () => {
  liveStream();
  mealCardsStand('logged', 399);
  mockParams = { thread: '7' };
  jest.mocked(useThreadMessages).mockReturnValue({
    isFetchedAfterMount: true,
    data: {
      title: null,
      messages: [
        { id: 'stored-1', role: 'user', text: 'Had this for lunch' },
        { id: 'stored-2', role: 'bite', text: 'A Margherita!', mealCards: [MEAL_CARD] },
      ],
    },
  } as never);
  await renderBite();

  expect(await screen.findByText('Added to lunch · 399 kcal')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  expect(supabase.from).toHaveBeenCalledWith('coach_meal_cards');
  mockParams = NEW_CHAT;
});

it('opens a saved chat on its proposals as they stand now', async () => {
  liveStream();
  proposalsStand('applied');
  mockParams = { thread: '7' };
  jest.mocked(useThreadMessages).mockReturnValue({
    isFetchedAfterMount: true,
    data: {
      title: 'Knee pain on squats',
      messages: [
        { id: 'stored-1', role: 'user', text: 'My knee hurts.' },
        {
          id: 'stored-2',
          role: 'bite',
          text: 'Try this:',
          proposals: [
            {
              kind: 'workout',
              id: 42,
              workout: { name: 'Lower body', type: null },
              swaps: [
                {
                  from: 'Back squat',
                  to: 'Leg press',
                  sets: 3,
                  target: { reps: { min: 10, max: 12 } },
                },
              ],
            },
          ],
        },
      ],
    },
  } as never);
  await renderBite();

  expect(await screen.findByText('Applied: Leg press instead of Back squat')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  mockParams = NEW_CHAT;
});

it('says when Bite is still on the last message', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'error', reason: 'call_in_progress' });
  await stream.end();

  expect(
    screen.getByText('Bite is still on your last message. Try again in a moment.'),
  ).toBeOnTheScreen();
});

it('forgets the new thread of a message that was refused', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'thread', threadId: 7 },
    { event: 'error', reason: 'call_in_progress', dropped: true },
  );
  await stream.end();

  await fireEvent.press(screen.getByRole('button', { name: 'Ask again' }));

  expect(stream.request()?.threadId).toBeUndefined();
});

it('keeps the new thread of a question that stays in it unanswered', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'thread', threadId: 7 }, { event: 'error', reason: 'unavailable' });
  await stream.end();

  await fireEvent.press(screen.getByRole('button', { name: 'Ask again' }));

  expect(stream.request()?.threadId).toBe(7);
});

it('starts a new thread when its thread is gone', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'thread', threadId: 7 }, { event: 'error', reason: 'unavailable' });
  await stream.end();
  jest.mocked(streamChat).mockRejectedValueOnce(new ChatRequestError(404));
  await fireEvent.press(screen.getByRole('button', { name: 'Ask again' }));

  await fireEvent.press(screen.getByRole('button', { name: 'Ask again' }));

  expect(stream.request()?.threadId).toBeUndefined();
});

it('says an answer was cut off when it ends without its end', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send({ event: 'text', text: 'Your week' });

  await stream.end();

  expect(screen.getByText('Cut off')).toBeOnTheScreen();
  expect(screen.getByText("Bite couldn't answer just now. Try again.")).toBeOnTheScreen();
});

it('does not call an answer cut off that came whole but was not saved', async () => {
  const stream = liveStream();
  await renderBite();
  await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
  await stream.send(
    { event: 'text', text: 'A good week.' },
    { event: 'error', reason: 'not_saved' },
  );
  await stream.end();

  expect(screen.getByText("This answer couldn't be saved.")).toBeOnTheScreen();
  expect(screen.queryByText('Cut off')).toBeNull();
});

it('goes on in a saved chat, with its name and messages, and opens the chats', async () => {
  const stream = liveStream();
  mockParams = { thread: '7' };
  jest.mocked(useThreadMessages).mockReturnValue({
    isFetchedAfterMount: true,
    data: {
      title: 'Knee pain on squats',
      messages: [
        { id: 'stored-1', role: 'user', text: 'My knee hurts.' },
        {
          id: 'stored-2',
          role: 'bite',
          text: 'Try leg press today.',
          expression: 'neutral',
        },
      ],
    },
  } as never);
  await renderBite();
  expect(screen.getByText('Knee pain on squats')).toBeTruthy();
  expect(screen.getByText('Try leg press today.')).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('Message'), 'And tomorrow?');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  expect(stream.request()?.threadId).toBe(7);

  // The chats know the chat under them, to go back to it rather than open it twice.
  await fireEvent.press(screen.getByRole('button', { name: 'Chats' }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/bite/chats',
    params: { current: '7' },
  });
  mockParams = NEW_CHAT;
});

it('goes back to the chats from a chat opened over them', async () => {
  liveStream();
  mockParams = { thread: '7', from: 'chats' };
  jest.mocked(useThreadMessages).mockReturnValue({
    isFetchedAfterMount: true,
    data: { title: 'Knee pain on squats', messages: [] },
  } as never);
  await renderBite();
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Chats' }));

  expect(router.back).toHaveBeenCalledTimes(2);
  expect(router.push).not.toHaveBeenCalled();
  mockParams = NEW_CHAT;
});

it('starts a new chat when the saved one is gone', async () => {
  liveStream();
  mockParams = { thread: '7' };
  jest
    .mocked(useThreadMessages)
    .mockReturnValue({ isFetchedAfterMount: true, data: null } as never);
  await renderBite();
  expect(screen.getByRole('button', { name: 'How was my week?' })).toBeTruthy();
  mockParams = NEW_CHAT;
});

it('waits for a saved chat as it is now, not as it was kept', async () => {
  mockParams = { thread: '7' };
  jest.mocked(useThreadMessages).mockReturnValue({
    isFetchedAfterMount: false,
    isPending: false,
    isError: false,
    isFetching: true,
    data: { title: 'Old', messages: [{ id: 'stored-1', role: 'user', text: 'Kept from before' }] },
  } as never);
  await renderBite();
  expect(screen.queryByText('Kept from before')).toBeNull();
  mockParams = NEW_CHAT;
});

describe('opened from the tab bar', () => {
  const lastChat = (hoursAgo: number) => ({
    id: 9,
    title: 'Knee pain on squats',
    lastMessageAt: new Date(Date.now() - hoursAgo * 60 * 60 * 1000),
    lastMessage: 'Try leg press.',
    lastPhotos: 0,
    firstPhotos: 0,
    lastVoice: false,
    firstVoice: false,
    expression: 'neutral' as const,
  });
  afterEach(() => {
    mockParams = NEW_CHAT;
    jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: null } as never);
  });

  it('goes on in the last chat while it is recent, deciding once', async () => {
    mockParams = {};
    jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: lastChat(2) } as never);
    await renderBite();
    expect(router.setParams).toHaveBeenCalledWith({ thread: '9', fresh: '', offer: '' });
  });

  it('starts a new chat after six hours, offering the last', async () => {
    mockParams = {};
    jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: lastChat(8) } as never);
    await renderBite();
    expect(router.setParams).toHaveBeenCalledWith({
      thread: '',
      fresh: expect.stringMatching(/^\d+$/),
      offer: '9',
    });
  });

  it('offers the last chat to continue, and all chats', async () => {
    mockParams = { thread: '', fresh: '1', offer: '9' };
    jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: lastChat(8) } as never);
    await renderBite();
    expect(screen.getByText('CONTINUE')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /Knee pain on squats/ }));
    expect(router.setParams).toHaveBeenCalledWith({ thread: '9', fresh: '', offer: '' });
    await fireEvent.press(screen.getByRole('button', { name: 'All chats' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/bite/chats', params: {} });
  });

  it('offers nothing to continue on a new chat asked for from the chats', async () => {
    jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: lastChat(8) } as never);
    await renderBite();
    expect(screen.queryByText('CONTINUE')).toBeNull();
  });

  it('keeps a new chat open when its own first message makes it the last chat', async () => {
    const stream = liveStream();
    const { rerender } = await renderBite();
    await fireEvent.press(screen.getByRole('button', { name: 'How was my week?' }));
    await stream.send({ event: 'thread', threadId: 9 }, { event: 'text', text: 'A quiet week.' });
    jest.mocked(useLastThread).mockReturnValue({ isPending: false, data: lastChat(0) } as never);
    await rerender(<BiteScreen />);
    expect(screen.getByText('A quiet week.')).toBeTruthy();
    expect(router.setParams).not.toHaveBeenCalled();
    expect(stream.aborted()).toBeFalsy();
  });
});

it('shows when each day of a chat over several days began', async () => {
  mockParams = { thread: '7' };
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  jest.mocked(useThreadMessages).mockReturnValue({
    isFetchedAfterMount: true,
    data: {
      title: 'Knee',
      messages: [
        { id: 'stored-1', role: 'user', text: 'My knee hurts.', createdAt: yesterday },
        { id: 'stored-2', role: 'bite', text: 'Rest it.', createdAt: new Date() },
      ],
    },
  } as never);
  await renderBite();
  expect(screen.getByText(/^Yesterday /)).toBeTruthy();
  expect(screen.getByText(/^Today /)).toBeTruthy();
  mockParams = NEW_CHAT;
  jest.mocked(useThreadMessages).mockReturnValue({ data: undefined } as never);
});
