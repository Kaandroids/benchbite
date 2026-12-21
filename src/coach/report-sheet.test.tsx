import { supabase } from '@/lib/supabase';
import { fireEvent, render, screen } from '@/test/render';

import { ReportSheet } from './report-sheet';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));

/** Lets coach_answer_reports answer an insert with `error`. */
function reportsAnswer(error: { code: string } | null = null) {
  const insert = jest.fn().mockResolvedValue({ error });
  jest.mocked(supabase.from).mockReturnValue({ insert } as never);
  return insert;
}

beforeEach(() => jest.clearAllMocks());

it('asks why, and sends nothing until a reason is chosen', async () => {
  const insert = reportsAnswer();
  await render(<ReportSheet messageId={12} onSent={jest.fn()} onClose={jest.fn()} />);

  expect(screen.getByRole('header', { name: "What's wrong with this answer?" })).toBeOnTheScreen();
  for (const reason of [
    'Harmful or unsafe',
    'Wrong or misleading',
    'Offensive',
    'Something else',
  ]) {
    expect(screen.getByRole('radio', { name: reason })).toBeOnTheScreen();
  }
  expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
  expect(insert).not.toHaveBeenCalled();
});

it('sends the reason chosen, with the note trimmed', async () => {
  const insert = reportsAnswer();
  const onSent = jest.fn();
  await render(<ReportSheet messageId={12} onSent={onSent} onClose={jest.fn()} />);

  await fireEvent.press(screen.getByRole('radio', { name: 'Harmful or unsafe' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Wrong or misleading' }));
  expect(screen.getByRole('radio', { name: 'Wrong or misleading' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Harmful or unsafe' })).not.toBeChecked();
  await fireEvent.changeText(screen.getByLabelText('Tell us more (optional)'), '  It was 120 g. ');
  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

  expect(supabase.from).toHaveBeenCalledWith('coach_answer_reports');
  expect(insert).toHaveBeenCalledWith({ message_id: 12, reason: 'wrong', note: 'It was 120 g.' });
  expect(onSent).toHaveBeenCalled();
});

it('sends no note when none is written', async () => {
  const insert = reportsAnswer();
  await render(<ReportSheet messageId={12} onSent={jest.fn()} onClose={jest.fn()} />);

  await fireEvent.press(screen.getByRole('radio', { name: 'Something else' }));
  await fireEvent.changeText(screen.getByLabelText('Tell us more (optional)'), '   ');
  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

  expect(insert).toHaveBeenCalledWith({ message_id: 12, reason: 'other' });
});

it('counts an answer reported before as sent', async () => {
  reportsAnswer({ code: '23505' });
  const onSent = jest.fn();
  await render(<ReportSheet messageId={12} onSent={onSent} onClose={jest.fn()} />);

  await fireEvent.press(screen.getByRole('radio', { name: 'Offensive' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

  expect(onSent).toHaveBeenCalled();
});

it('says so when the report could not be sent, and stays open', async () => {
  reportsAnswer({ code: '42501' });
  const onSent = jest.fn();
  await render(<ReportSheet messageId={12} onSent={onSent} onClose={jest.fn()} />);

  await fireEvent.press(screen.getByRole('radio', { name: 'Offensive' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

  expect(await screen.findByText("The report couldn't be sent. Try again.")).toBeOnTheScreen();
  expect(onSent).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Send report' })).toBeEnabled();
});
