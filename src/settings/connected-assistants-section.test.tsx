import { router } from 'expo-router';
import { Linking } from 'react-native';

import { usePlanSummary } from '@/premium/plan';
import { fireEvent, render, screen } from '@/test/render';

import { useConnectedAssistants, useDisconnectAssistant } from './connected-assistants';
import { ConnectedAssistantsSection } from './connected-assistants-section';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/premium/plan', () => ({ usePlanSummary: jest.fn() }));
jest.mock('./connected-assistants', () => ({
  useConnectedAssistants: jest.fn(),
  useDisconnectAssistant: jest.fn(),
}));

const CLAUDE = {
  clientId: 'client-claude',
  name: 'Claude',
  connectedAt: new Date('2026-12-08T10:00:00Z'),
};
const CHATGPT = {
  clientId: 'client-chatgpt',
  name: 'ChatGPT',
  logoUri: 'https://chatgpt.com/logo.png',
  connectedAt: new Date('2026-12-02T10:00:00Z'),
};

const mutate = jest.fn();

/** A mutation as the hook returns it, with `state` changes. */
function mutation(state: object = {}) {
  return { mutate, reset: jest.fn(), isPending: false, isError: false, ...state } as never;
}

function mockAssistants(state: object) {
  jest.mocked(useConnectedAssistants).mockReturnValue({ refetch: jest.fn(), ...state } as never);
}

function mockPlan(plan: 'free' | 'premium') {
  jest.mocked(usePlanSummary).mockReturnValue({ data: { plan } } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue();
  jest.mocked(useDisconnectAssistant).mockReturnValue(mutation());
  mockPlan('premium');
});

it('lists each assistant with the day it was connected and a way to disconnect it', async () => {
  mockAssistants({ data: [CLAUDE, CHATGPT] });
  await render(<ConnectedAssistantsSection />);
  expect(screen.getByText('Claude')).toBeOnTheScreen();
  expect(screen.getByText('ChatGPT')).toBeOnTheScreen();
  expect(screen.getAllByText(/Connected on/)).toHaveLength(2);
  // Claude has no logo, so its first letter stands in for it.
  expect(screen.getByText('C')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Disconnect Claude' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Disconnect ChatGPT' })).toBeOnTheScreen();
});

it('asks before it disconnects one, then revokes its grant', async () => {
  mockAssistants({ data: [CLAUDE] });
  await render(<ConnectedAssistantsSection />);
  await fireEvent.press(screen.getByRole('button', { name: 'Disconnect Claude' }));
  expect(screen.getByText('Disconnect Claude?')).toBeOnTheScreen();
  expect(screen.getByText('What it logged or changed stays in Benchbite.')).toBeOnTheScreen();
  expect(mutate).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Disconnect' }));
  expect(mutate).toHaveBeenCalledWith('client-claude', expect.anything());
});

it('says so when disconnecting failed', async () => {
  jest.mocked(useDisconnectAssistant).mockReturnValue(mutation({ isError: true }));
  mockAssistants({ data: [CLAUDE] });
  await render(<ConnectedAssistantsSection />);
  await fireEvent.press(screen.getByRole('button', { name: 'Disconnect Claude' }));
  expect(screen.getByText('Couldn’t disconnect it. Try again.')).toBeOnTheScreen();
});

it('with none and premium, links how to connect one', async () => {
  mockAssistants({ data: [] });
  await render(<ConnectedAssistantsSection />);
  expect(screen.getByText('No assistant connected')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('How to connect'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://benchbite.com/connect');
});

it('with none and no premium, leads to premium', async () => {
  mockPlan('free');
  mockAssistants({ data: [] });
  await render(<ConnectedAssistantsSection />);
  expect(screen.getByText('With premium, use Benchbite in Claude or ChatGPT.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('See premium'));
  expect(router.push).toHaveBeenCalledWith('/premium');
});

it('offers to try again when the list could not load', async () => {
  const refetch = jest.fn();
  mockAssistants({ isError: true, refetch });
  await render(<ConnectedAssistantsSection />);
  await fireEvent.press(screen.getByText('Try again'));
  expect(refetch).toHaveBeenCalled();
});
