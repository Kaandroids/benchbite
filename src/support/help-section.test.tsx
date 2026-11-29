import { router } from 'expo-router';

import { fireEvent, render, screen } from '@/test/render';

import { HelpSection } from './help-section';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

it('leads to the contact form, and says what it is for', async () => {
  await render(<HelpSection />);
  const row = screen.getByRole('button', { name: /^Contact us/ });
  expect(row).toHaveProp('accessibilityHint', 'Opens a form to write to us');
  expect(screen.getByText('Questions, ideas, anything else')).toBeOnTheScreen();

  await fireEvent.press(row);
  expect(router.push).toHaveBeenCalledWith('/contact');
});

it('leads to the bug report, and says what it is for', async () => {
  await render(<HelpSection />);
  const row = screen.getByRole('button', { name: /^Report a bug/ });
  expect(row).toHaveProp('accessibilityHint', 'Opens a form to report a bug');
  expect(screen.getByText('Something isn’t working')).toBeOnTheScreen();

  await fireEvent.press(row);
  expect(router.push).toHaveBeenCalledWith('/bug-report');
});
