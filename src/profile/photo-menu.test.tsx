import { pickSquarePhoto } from '@/lib/photos';
import { fireEvent, render, screen, waitFor } from '@/test/render';

import { PhotoMenu } from './photo-menu';

jest.mock('@/lib/photos', () => ({
  ...jest.requireActual<object>('@/lib/photos'),
  pickSquarePhoto: jest.fn(),
}));

const onPick = jest.fn();
const onRemove = jest.fn();
const onClose = jest.fn();

beforeEach(() => jest.clearAllMocks());

it('closes, then hands over the photo taken', async () => {
  jest.mocked(pickSquarePhoto).mockResolvedValue('file:///photo.jpg');
  await render(
    <PhotoMenu canRemove={false} onPick={onPick} onRemove={onRemove} onClose={onClose} />,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Take a photo' }));
  expect(onClose).toHaveBeenCalled();
  await waitFor(() => expect(onPick).toHaveBeenCalledWith('file:///photo.jpg'));
  expect(pickSquarePhoto).toHaveBeenCalledWith('camera');
  expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
});

it('hands over nothing when the picker is cancelled', async () => {
  jest.mocked(pickSquarePhoto).mockResolvedValue(null);
  await render(<PhotoMenu canRemove onPick={onPick} onRemove={onRemove} onClose={onClose} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Choose from library' }));
  await waitFor(() => expect(pickSquarePhoto).toHaveBeenCalledWith('library'));
  expect(onPick).not.toHaveBeenCalled();
});
