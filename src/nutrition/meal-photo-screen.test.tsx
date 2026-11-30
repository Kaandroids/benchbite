import { router } from 'expo-router';

import { useAiAccess } from '@/ai/access';
import {
  act,
  createTestQueryClient,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/test/render';

import { useLogEstimate } from './entries';
import { takeLoggedEstimate } from './meal-photo-handover';
import { discardPhotos } from '@/lib/photos';

import { EstimateFailure, estimateMeal, type EstimateItem } from './meal-estimate';
import { MealPhotoScreen } from './meal-photo-screen';
import { useDayEntries } from './meals';
import { useDayTargets } from './targets';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('@/ai/access', () => ({
  ...jest.requireActual('@/ai/access'),
  useAiAccess: jest.fn(),
}));
jest.mock('./meal-estimate', () => ({
  ...jest.requireActual('./meal-estimate'),
  estimateMeal: jest.fn(),
}));
jest.mock('@/lib/photos', () => ({
  ...jest.requireActual('@/lib/photos'),
  discardPhotos: jest.fn(),
}));
jest.mock('./entries', () => ({ useLogEstimate: jest.fn() }));
jest.mock('./meals', () => ({ ...jest.requireActual('./meals'), useDayEntries: jest.fn() }));
jest.mock('./targets', () => ({ useDayTargets: jest.fn() }));

const EGGS: EstimateItem = {
  name: 'Scrambled eggs',
  searchName: 'Egg, scrambled',
  grams: 120,
  confidence: 0.8,
  food: { ref: { kind: 'library', id: 'E111200' }, name: 'Egg, scrambled' },
  per100: { kcal: 150, proteinG: 10, carbsG: 1, fatG: 11 },
  estimated: false,
};

const JUICE: EstimateItem = {
  name: 'Orange juice',
  searchName: 'Orange juice',
  grams: 200,
  confidence: 0.6,
  per100: { kcal: 45, proteinG: 0.7, carbsG: 10, fatG: 0.2 },
  estimated: true,
};

const mutateAsync = jest.fn();

/** An estimate that waits until `answer` is called with what it gives. */
function pendingEstimate() {
  let answer: (value: unknown) => void = () => {};
  let fail: (error: unknown) => void = () => {};
  jest.mocked(estimateMeal).mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        answer = resolve as never;
        fail = reject;
      }),
  );
  return {
    answer: (value: unknown) => act(async () => answer(value)),
    fail: (error: unknown) => act(async () => fail(error)),
  };
}

async function showEstimate(items = [EGGS, JUICE]) {
  jest.mocked(estimateMeal).mockResolvedValueOnce({ isFood: true, items });
  await render(<MealPhotoScreen meal="breakfast" day="2026-10-30" photos={['file://a.jpg']} />);
}

function mockLogging(state: { isPending: boolean }) {
  jest.mocked(useLogEstimate).mockReturnValue({ mutateAsync, isError: false, ...state } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLogging({ isPending: false });
  jest.mocked(useDayEntries).mockReturnValue({ data: [] } as never);
  jest.mocked(useDayTargets).mockReturnValue({ data: { calories: 2000 } } as never);
  jest.mocked(useAiAccess).mockReturnValue({ data: undefined } as never);
});

describe('MealPhotoScreen', () => {
  it('shows Bite looking at the photos, and cancels without logging', async () => {
    pendingEstimate();
    await render(
      <MealPhotoScreen
        meal="breakfast"
        day="2026-10-30"
        photos={['file://a.jpg', 'file://b.jpg']}
      />,
    );

    expect(screen.getByText('Breakfast from a photo')).toBeTruthy();
    expect(screen.getByText('Bite is looking at your meal…')).toBeTruthy();
    expect(screen.getByLabelText('Photo 2')).toBeTruthy();
    expect(estimateMeal).toHaveBeenCalledWith(
      { photos: ['file://a.jpg', 'file://b.jpg'], language: 'en', meal: 'breakfast' },
      expect.any(AbortSignal),
    );
    const signal = jest.mocked(estimateMeal).mock.calls[0]![1]!;

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(signal.aborted).toBe(true);
    expect(router.back).toHaveBeenCalled();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('deletes the photos when it closes', async () => {
    pendingEstimate();
    const { unmount } = await render(
      <MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file:///cache/a.jpg']} />,
    );
    expect(discardPhotos).not.toHaveBeenCalled();
    await act(async () => unmount());
    expect(discardPhotos).toHaveBeenCalledWith(['file:///cache/a.jpg']);
  });

  it('shows each food with its grams and calories, and the totals', async () => {
    await showEstimate();

    // Bite is fairly sure of the eggs, which are most of the calories, and less of the juice.
    expect(screen.getByText('Estimate · medium confidence')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Scrambled eggs, 120 grams, 180 kcal, change the amount',
      }),
    ).toBeTruthy();
    const juice = screen.getByRole('button', {
      name: 'Orange juice, 200 grams, 90 kcal, estimated, not found in the library, change the amount',
    });
    expect(within(juice).getByText('Estimated')).toBeTruthy();
    // 180 + 90 kcal; 12 + 1.4 g protein; 1.2 + 20 g carbs; 13.2 + 0.4 g fat.
    expect(screen.getByLabelText('270 kcal')).toBeTruthy();
    expect(screen.getByLabelText('13 g Protein')).toBeTruthy();
    expect(screen.getByLabelText('21 g Carbs')).toBeTruthy();
    expect(screen.getByLabelText('14 g Fat')).toBeTruthy();
    // Each total and its label stay on one line, shrinking to fit, as "Kohlenhydrate" must.
    for (const text of ['270', 'kcal', '21 g', 'Carbs']) {
      expect(screen.getByText(text)).toHaveProp('numberOfLines', 1);
      expect(screen.getByText(text)).toHaveProp('adjustsFontSizeToFit', true);
    }
  });

  it('changes the grams of a food in the amount form', async () => {
    await showEstimate();
    await fireEvent.press(screen.getByRole('button', { name: /^Scrambled eggs, 120 grams/ }));
    await fireEvent.changeText(screen.getByLabelText('Grams'), '60');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('button', { name: /^Scrambled eggs, 60 grams, 90 kcal/ })).toBeTruthy();
    expect(screen.getByLabelText('180 kcal')).toBeTruthy();
  });

  it('estimates again only once a note says what is off', async () => {
    await showEstimate();
    const again = screen.getByRole('button', { name: 'Estimate again' });
    expect(again).toBeDisabled();

    const pending = pendingEstimate();
    await fireEvent.changeText(screen.getByLabelText('Something off?'), ' Half the juice ');
    await fireEvent.press(screen.getByRole('button', { name: 'Estimate again' }));

    expect(estimateMeal).toHaveBeenLastCalledWith(
      {
        photos: ['file://a.jpg'],
        language: 'en',
        meal: 'breakfast',
        correction: {
          note: 'Half the juice',
          previous: [
            { name: 'Scrambled eggs', grams: 120 },
            { name: 'Orange juice', grams: 200 },
          ],
        },
      },
      expect.any(AbortSignal),
    );
    expect(screen.getByText('Bite is looking at your meal…')).toBeTruthy();
    await pending.answer({ isFood: true, items: [EGGS, { ...JUICE, grams: 100 }] });
    expect(screen.getByRole('button', { name: /^Orange juice, 100 grams/ })).toBeTruthy();
  });

  it("logs the estimate's items", async () => {
    const logged = {
      day: '2026-10-30',
      entryIds: [1, 2],
      foods: [EGGS.food!.ref, { kind: 'custom', id: 9 }],
      createdFoodIds: [9],
      calories: 270,
    };
    mutateAsync.mockResolvedValue(logged);
    await showEstimate();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to breakfast' }));

    expect(mutateAsync).toHaveBeenCalledWith({
      day: '2026-10-30',
      meal: 'breakfast',
      // Turned into what log_meal_estimate() takes as Bite's meal cards turn them (logItemOf).
      items: [EGGS, JUICE],
    });
    expect(router.back).toHaveBeenCalled();
    expect(takeLoggedEstimate('breakfast', '2026-10-30')).toEqual({ ...logged, meal: 'breakfast' });
  });

  it('says why an estimate was refused, only while it is the one on the screen', async () => {
    mutateAsync.mockRejectedValue({ code: 'BB024' });
    await showEstimate();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to breakfast' }));
    jest.mocked(useLogEstimate).mockReturnValue({
      mutateAsync,
      isPending: false,
      isError: true,
      error: { code: 'BB024' },
      variables: mutateAsync.mock.calls[0][0],
    } as never);
    await screen.rerender(
      <MealPhotoScreen meal="breakfast" day="2026-10-30" photos={['file://a.jpg']} />,
    );
    const refusal = /would take you past 200 of your own/;
    expect(screen.getByText(refusal)).toBeOnTheScreen();

    const pending = pendingEstimate();
    await fireEvent.changeText(screen.getByLabelText('Something off?'), 'No juice');
    await fireEvent.press(screen.getByRole('button', { name: 'Estimate again' }));
    await pending.answer({ isFood: true, items: [EGGS] });

    expect(screen.queryByText(refusal)).toBeNull();
  });

  it('waits to be left while the foods are added', async () => {
    await showEstimate();
    mockLogging({ isPending: true });
    await screen.rerender(
      <MealPhotoScreen meal="breakfast" day="2026-10-30" photos={['file://a.jpg']} />,
    );

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(router.back).not.toHaveBeenCalled();
  });

  it('says when the photos show no meal, and takes another one', async () => {
    jest.mocked(estimateMeal).mockResolvedValueOnce({
      isFood: false,
      items: [],
      note: 'Bite sees a laptop on a desk.',
    });
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);

    expect(screen.getByText('This doesn’t look like a meal')).toBeTruthy();
    expect(
      screen.getByText(
        'Bite sees a laptop on a desk. Take a photo of the plate from above, with all of it in view.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try another photo' }));
    expect(screen.getByText('Up to 3 photos of the same meal')).toBeTruthy();
  });

  it('logs why an estimate failed, as preparing a photo on the device', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const failure = new Error('The scaled photo came without its data');
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(failure);

    expect(screen.getByText('Bite couldn’t look at your meal')).toBeTruthy();
    expect(warn).toHaveBeenCalledWith('Could not estimate the meal', failure);
    warn.mockRestore();
  });

  it('offers to try again after a failure', async () => {
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('unavailable'));

    expect(screen.getByText('Bite couldn’t look at your meal')).toBeTruthy();
    jest.mocked(estimateMeal).mockResolvedValueOnce({ isFood: true, items: [EGGS] });
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(estimateMeal).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Estimate · high confidence')).toBeTruthy();
  });

  it("says the week's photos are used up in a sheet, and leaves with it", async () => {
    jest.mocked(useAiAccess).mockReturnValue({
      data: { byCount: true, resetsAt: new Date(2026, 10, 9) },
    } as never);
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('limit_reached'));

    expect(screen.getByText("You've used this week's meal photos")).toBeTruthy();
    expect(screen.queryByText("You've used up Bite for now")).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(router.back).toHaveBeenCalled();
  });

  it('opens premium from the sheet, leaving the screen', async () => {
    jest.mocked(useAiAccess).mockReturnValue({
      data: { byCount: true, resetsAt: new Date(2026, 10, 9) },
    } as never);
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('limit_reached'));

    await fireEvent.press(screen.getByRole('button', { name: 'See premium' }));

    expect(router.back).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'See premium' })).toBeNull();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/premium'));
  });

  it('goes back to the estimate there was when a correction is refused', async () => {
    jest.mocked(useAiAccess).mockReturnValue({
      data: { byCount: true, resetsAt: new Date(2026, 10, 9) },
    } as never);
    await showEstimate();
    await fireEvent.changeText(screen.getByLabelText('Something off?'), 'Half the juice');
    const second = pendingEstimate();
    await fireEvent.press(screen.getByRole('button', { name: 'Estimate again' }));
    await second.fail(new EstimateFailure('limit_reached'));

    expect(screen.getByText("You've used this week's meal photos")).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));

    expect(router.back).not.toHaveBeenCalled();
    expect(screen.queryByText("You've used this week's meal photos")).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to breakfast' })).toBeTruthy();
  });

  it('shows neither refusal until it is known which it is', async () => {
    jest.mocked(useAiAccess).mockReturnValue({ data: undefined, isPending: true } as never);
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('limit_reached'));

    expect(screen.queryByText("You've used up Bite for now")).toBeNull();
    expect(screen.queryByText("You've used this week's meal photos")).toBeNull();
  });

  it('reads access again once an estimate settles, as it may have used the last photo', async () => {
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    jest.mocked(estimateMeal).mockResolvedValueOnce({ isFood: true, items: [EGGS] });
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />, {
      queryClient,
    });

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['ai', 'access'] }));
  });

  it('tells a plan with Bite that its budget is used up, as the chat does', async () => {
    jest.mocked(useAiAccess).mockReturnValue({ data: { byCount: false } } as never);
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('limit_reached'));

    expect(screen.getByText("You've used up Bite for now")).toBeTruthy();
  });

  it('tells a plan with Bite in its grace hour that it is back once the plan renews', async () => {
    jest
      .mocked(useAiAccess)
      .mockReturnValue({ data: { byCount: false }, isPending: false } as never);
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('limit_reached'));

    expect(screen.getByText(/as soon as your plan renews/)).toBeTruthy();
  });

  // A free user's photos open again on a day of their own, which the card cannot name then.
  it('promises no renewal when the access could not be read', async () => {
    jest.mocked(useAiAccess).mockReturnValue({ data: undefined, isPending: false } as never);
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('limit_reached'));

    expect(screen.getByText("You've used up Bite for now")).toBeTruthy();
    expect(screen.getByText('Your plan, meals and workouts keep working as usual.')).toBeTruthy();
    expect(screen.queryByText(/as soon as your plan renews/)).toBeNull();
  });

  it('tells why Bite cannot be used now, as the chat does', async () => {
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('account_required'));

    expect(screen.getByText('Bite needs an account')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Create an account' }));
    expect(router.push).toHaveBeenCalledWith('/account/create');
  });

  it('offers the AI consent when the estimate was refused for want of it', async () => {
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('consent_required'));

    expect(screen.getByText('Bite needs your OK')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Give your OK' }));
    expect(router.push).toHaveBeenCalledWith('/ai-consent');
  });

  it('sends the same photos again once the user consented', async () => {
    const first = pendingEstimate();
    await render(<MealPhotoScreen meal="lunch" day="2026-10-30" photos={['file://a.jpg']} />);
    await first.fail(new EstimateFailure('consent_required'));

    pendingEstimate();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(estimateMeal).toHaveBeenCalledTimes(2);
    expect(jest.mocked(estimateMeal).mock.calls[1]?.[0]).toEqual(
      jest.mocked(estimateMeal).mock.calls[0]?.[0],
    );
    expect(screen.queryByText('Bite needs your OK')).toBeNull();
  });
});
