import { render, screen } from '@/test/render';

import { AcceptedSheet } from './accepted-sheet';
import { useMySharing } from './sharing';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('./sharing', () => ({
  ...jest.requireActual<object>('./sharing'),
  useMySharing: jest.fn(),
}));

it('says nothing of what the friend sees until it has loaded', async () => {
  jest.mocked(useMySharing).mockReturnValue({ data: undefined, isPending: true } as never);
  await render(<AcceptedSheet name="Ben" onChange={jest.fn()} onClose={jest.fn()} />);
  expect(screen.queryByText('Off')).toBeNull();
});

it('shows the default once loaded', async () => {
  jest.mocked(useMySharing).mockReturnValue({
    data: { consentGivenAt: null, defaults: ['records'], friends: [] },
  } as never);
  await render(<AcceptedSheet name="Ben" onChange={jest.fn()} onClose={jest.fn()} />);
  expect(screen.getAllByText('On')).toHaveLength(1);
});
