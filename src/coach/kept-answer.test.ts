import { findKeptAnswer, keptAnswer, LOOK_EVERY_MS, LOOKS, type Sent } from './kept-answer';
import { lastMessages } from './threads';
import type { ChatMessage } from './use-chat';

jest.mock('./threads', () => ({ lastMessages: jest.fn() }));

const SENT_AT = new Date('2026-12-06T12:02:42Z');
const SENT: Sent = { text: 'Lunch', photos: 2, voice: false, at: SENT_AT };

const at = (seconds: number) => new Date(SENT_AT.getTime() + seconds * 1000);
const photo = { path: 'a.jpg' } as never;

const EARLIER: ChatMessage[] = [
  { id: 'stored-1', role: 'user', text: 'Hi', createdAt: at(-60) },
  { id: 'stored-2', role: 'bite', text: 'Hello!', createdAt: at(-60) },
];
const QUESTION: ChatMessage = {
  id: 'stored-3',
  role: 'user',
  text: 'Lunch',
  photos: [photo, photo],
  createdAt: at(15),
};
const ANSWER: ChatMessage = {
  id: 'stored-4',
  role: 'bite',
  text: 'Added it to a card.',
  mealCards: [{ id: 85 } as never],
  createdAt: at(15),
};

describe('keptAnswer', () => {
  it('finds the answer kept after the question sent', () => {
    expect(keptAnswer([...EARLIER, QUESTION, ANSWER], SENT)).toEqual({ answer: ANSWER });
  });

  it('finds nothing while only earlier messages are kept', () => {
    expect(keptAnswer(EARLIER, SENT)).toBe('nothing');
  });

  it('says a question kept without an answer was not answered', () => {
    expect(keptAnswer([...EARLIER, QUESTION], SENT)).toBe('unanswered');
  });

  it('takes no earlier question for the one sent, though it says the same', () => {
    const same = { ...QUESTION, createdAt: at(-30) };
    expect(keptAnswer([same, ANSWER], SENT)).toBe('nothing');
  });

  it('allows for a phone clock a little ahead', () => {
    const kept = { ...QUESTION, createdAt: at(-1) };
    expect(keptAnswer([kept, ANSWER], SENT)).toEqual({ answer: ANSWER });
  });

  it('takes no other question kept after it for the one sent', () => {
    expect(keptAnswer([{ ...QUESTION, text: 'Dinner' }, ANSWER], SENT)).toBe('nothing');
    expect(keptAnswer([{ ...QUESTION, photos: [photo] }, ANSWER], SENT)).toBe('nothing');
  });

  it('knows a voice message by its voice, as its text is what was said', () => {
    const voice: ChatMessage = {
      ...QUESTION,
      text: 'Two small potatoes',
      photos: undefined,
      voice: { durationMs: 5000 } as never,
    };
    expect(keptAnswer([voice, ANSWER], { text: '', photos: 0, voice: true, at: SENT_AT })).toEqual({
      answer: ANSWER,
    });
  });
});

describe('findKeptAnswer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(lastMessages).mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const page = (messages: ChatMessage[]) => messages;

  it('gives the answer kept before the app came back at once', async () => {
    jest.mocked(lastMessages).mockResolvedValue(page([QUESTION, ANSWER]));

    await expect(findKeptAnswer(41, SENT, new AbortController().signal)).resolves.toEqual({
      answer: ANSWER,
      stopped: false,
    });
    expect(lastMessages).toHaveBeenCalledWith(41);
  });

  it('reads again until an answer still being written is kept', async () => {
    jest
      .mocked(lastMessages)
      .mockResolvedValueOnce(page(EARLIER))
      .mockResolvedValueOnce(page(EARLIER))
      .mockResolvedValue(page([...EARLIER, QUESTION, ANSWER]));

    const found = findKeptAnswer(41, SENT, new AbortController().signal);
    await jest.advanceTimersByTimeAsync(2 * LOOK_EVERY_MS);

    await expect(found).resolves.toEqual({ answer: ANSWER, stopped: false });
    expect(lastMessages).toHaveBeenCalledTimes(3);
  });

  it('gives nothing without a thread, reading none', async () => {
    await expect(findKeptAnswer(undefined, SENT, new AbortController().signal)).resolves.toEqual({
      stopped: false,
    });
    expect(lastMessages).not.toHaveBeenCalled();
  });

  it('gives up once the question is kept without an answer', async () => {
    jest.mocked(lastMessages).mockResolvedValue(page([QUESTION]));

    await expect(findKeptAnswer(41, SENT, new AbortController().signal)).resolves.toEqual({
      stopped: false,
    });
    expect(lastMessages).toHaveBeenCalledTimes(1);
  });

  it('gives up when no answer is kept in time', async () => {
    jest.mocked(lastMessages).mockResolvedValue(page(EARLIER));

    const found = findKeptAnswer(41, SENT, new AbortController().signal);
    await jest.advanceTimersByTimeAsync(LOOKS * LOOK_EVERY_MS);

    await expect(found).resolves.toEqual({ stopped: false });
    expect(lastMessages).toHaveBeenCalledTimes(LOOKS);
  });

  it('gives up when the thread cannot be read again, as with no network', async () => {
    jest.mocked(lastMessages).mockRejectedValue(new Error('offline'));

    const found = findKeptAnswer(41, SENT, new AbortController().signal);
    await jest.advanceTimersByTimeAsync(LOOK_EVERY_MS);

    await expect(found).resolves.toEqual({ stopped: false });
    expect(lastMessages).toHaveBeenCalledTimes(2);
  });

  it('stops waiting when stopped', async () => {
    jest.mocked(lastMessages).mockResolvedValue(page(EARLIER));
    const controller = new AbortController();

    const found = findKeptAnswer(41, SENT, controller.signal);
    await jest.advanceTimersByTimeAsync(0);
    controller.abort();

    await expect(found).resolves.toEqual({ stopped: true });
  });
});
