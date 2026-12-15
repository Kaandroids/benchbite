import { addDays, toIsoDate } from '@/i18n/dates';
import { supabase } from '@/lib/supabase';
import { act, fireEvent, render, screen, waitFor } from '@/test/render';

import { ProposalCard } from './proposal-card';
import { type ProposalState, type ShownProposal as Card, useProposalStates } from './proposals';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

const WORKOUT: Card = {
  kind: 'workout',
  id: 7,
  workout: { name: 'Lower body', type: null },
  swaps: [
    {
      from: 'Back squat',
      to: 'Leg press',
      sets: 3,
      target: { reps: { min: 10, max: 12 } },
      why: 'easier on the knee',
    },
  ],
};
const TARGETS: Card = {
  kind: 'targets',
  id: 8,
  from: { calories: 2250, proteinG: 140, carbsG: 220, fatG: 70 },
  to: { calories: 2100, proteinG: 150, carbsG: 220, fatG: 70 },
};
const TODAY = toIsoDate(new Date());
const YESTERDAY = toIsoDate(addDays(new Date(), -1));
const FOOD_LOG: Card = {
  kind: 'food_log',
  id: 9,
  changes: [
    {
      food: 'Pizza Margherita',
      from: { day: TODAY, meal: 'lunch', grams: 150, kcal: 399 },
      to: { day: TODAY, meal: 'dinner', grams: 150, kcal: 399 },
    },
    { food: 'Chocolate bar', from: { day: TODAY, meal: 'snack', grams: 50, kcal: 268 } },
  ],
};
const pending: ProposalState = { status: 'pending', expired: false };

/** Lets decide_coach_proposal() answer with `status`, or refuse with `code`. */
function decides(status: string | null, code?: string) {
  jest
    .mocked(supabase.rpc)
    .mockResolvedValue({ data: status, error: code ? { code } : null } as never);
}

beforeEach(() => jest.clearAllMocks());

it('shows the exercises a workout change swaps, from today', async () => {
  await render(<ProposalCard card={WORKOUT} state={pending} />);

  expect(screen.getByText('Lower body')).toBeOnTheScreen();
  expect(screen.getByText('From today')).toBeOnTheScreen();
  expect(
    screen.getByLabelText('Leg press instead of Back squat, 3 × 10–12 reps · easier on the knee'),
  ).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Apply' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Keep as is' })).toBeOnTheScreen();
});

it('names a workout without a name by its type', async () => {
  await render(
    <ProposalCard card={{ ...WORKOUT, workout: { name: null, type: 'lower' } }} state={pending} />,
  );

  expect(screen.getByRole('header')).toHaveTextContent('Lower body');
});

it('shows only the targets that change, from today', async () => {
  await render(<ProposalCard card={TARGETS} state={pending} />);

  expect(screen.getByText('Daily targets')).toBeOnTheScreen();
  expect(screen.getByText('From today')).toBeOnTheScreen();
  expect(screen.getByLabelText('Calories: 2,100 kcal instead of 2,250 kcal')).toBeOnTheScreen();
  expect(screen.getByLabelText('Protein: 150 g instead of 140 g')).toBeOnTheScreen();
  expect(screen.queryByText('Carbs')).not.toBeOnTheScreen();
  expect(screen.queryByText('Fat')).not.toBeOnTheScreen();
});

it('shows only the new targets when none were in use', async () => {
  await render(<ProposalCard card={{ ...TARGETS, from: null }} state={pending} />);

  expect(screen.getByLabelText('Calories: 2,100 kcal')).toBeOnTheScreen();
  expect(screen.getByLabelText('Fat: 70 g')).toBeOnTheScreen();
  expect(screen.queryByText('2,250 kcal')).not.toBeOnTheScreen();
});

it('applies a change and folds into a line with Undo, which undoes it', async () => {
  decides('applied');
  await render(<ProposalCard card={TARGETS} state={pending} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

  expect(supabase.rpc).toHaveBeenCalledWith('decide_coach_proposal', {
    proposal_id: 8,
    decision: 'apply',
    today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  });
  // The states on the screen hold the new status; here it comes in as a new state.
  await screen.rerender(<ProposalCard card={TARGETS} state={{ ...pending, status: 'applied' }} />);
  expect(screen.getByText('Applied: 2,100 kcal and 150 g protein a day')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeOnTheScreen();

  decides('undone');
  await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
  expect(supabase.rpc).toHaveBeenLastCalledWith(
    'decide_coach_proposal',
    expect.objectContaining({ proposal_id: 8, decision: 'undo' }),
  );
  await screen.rerender(<ProposalCard card={TARGETS} state={{ ...pending, status: 'undone' }} />);
  expect(screen.getByText('Undone')).toBeOnTheScreen();
  expect(screen.queryByRole('button')).not.toBeOnTheScreen();
});

it('says a proposal a newer one replaced, with nothing to decide', async () => {
  await render(<ProposalCard card={WORKOUT} state={{ ...pending, status: 'replaced' }} />);

  expect(screen.getByText('Replaced by the newer proposal below')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeOnTheScreen();
});

it('keeps things as they are', async () => {
  decides('kept');
  await render(<ProposalCard card={WORKOUT} state={pending} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Keep as is' }));

  expect(supabase.rpc).toHaveBeenCalledWith(
    'decide_coach_proposal',
    expect.objectContaining({ proposal_id: 7, decision: 'keep' }),
  );
  await screen.rerender(<ProposalCard card={WORKOUT} state={{ ...pending, status: 'kept' }} />);
  expect(screen.getByText('Kept as it is')).toBeOnTheScreen();
});

it('sums up an applied workout change', async () => {
  await render(<ProposalCard card={WORKOUT} state={{ ...pending, status: 'applied' }} />);

  expect(screen.getByText('Applied: Leg press instead of Back squat')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
});

it.each([
  ['BB035', 'This changed since — ask Bite again'],
  ['BB036', 'This is out of date'],
  ['BB037', 'This is now below the least we recommend — ask Bite again'],
])('says why a change refused with %s cannot be applied', async (code, line) => {
  decides(null, code);
  await render(<ProposalCard card={TARGETS} state={pending} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

  expect(await screen.findByText(line)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeOnTheScreen();
});

it('still lets a change that changed since be kept as it is', async () => {
  decides(null, 'BB035');
  await render(<ProposalCard card={TARGETS} state={pending} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
  await screen.findByText('This changed since — ask Bite again');

  decides('kept');
  await fireEvent.press(screen.getByRole('button', { name: 'Keep as is' }));

  expect(supabase.rpc).toHaveBeenLastCalledWith(
    'decide_coach_proposal',
    expect.objectContaining({ proposal_id: 8, decision: 'keep' }),
  );
  expect(await screen.findByText('Kept as it is')).toBeOnTheScreen();
});

it('offers nothing for a change that is out of date', async () => {
  decides(null, 'BB036');
  await render(<ProposalCard card={TARGETS} state={pending} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
  await screen.findByText('This is out of date');

  expect(screen.queryByRole('button')).not.toBeOnTheScreen();
});

it('does not apply while Keep as is is sent', async () => {
  jest.mocked(supabase.rpc).mockReturnValue(new Promise(() => {}) as never);
  await render(<ProposalCard card={TARGETS} state={pending} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Keep as is' }));

  await waitFor(() => expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled());
});

it('offers Apply again after a request that failed', async () => {
  jest.mocked(supabase.rpc).mockRejectedValue(new Error('Network request failed'));
  await render(<ProposalCard card={TARGETS} state={pending} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

  expect(await screen.findByText("That didn't work. Try again.")).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Apply' })).toBeOnTheScreen();
});

it('no longer offers Undo when what applying left changed since', async () => {
  decides(null, 'BB035');
  await render(<ProposalCard card={WORKOUT} state={{ ...pending, status: 'applied' }} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

  expect(await screen.findByText('This changed since — ask Bite again')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeOnTheScreen();
  expect(screen.getByText('Applied: Leg press instead of Back squat')).toBeOnTheScreen();
});

it('says a proposal that waited too long is out of date', async () => {
  await render(<ProposalCard card={WORKOUT} state={{ status: 'pending', expired: true }} />);

  expect(screen.getByText('This is out of date')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeOnTheScreen();
});

it('waits for where a proposal stands before it may be applied', async () => {
  await render(<ProposalCard card={WORKOUT} waiting />);

  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Keep as is' })).toBeDisabled();
});

it('stays applied when Bite proposes again while Apply is sent', async () => {
  // The first list says the card is pending; the next, with the new proposal, never comes.
  jest.mocked(supabase.from).mockReturnValueOnce({
    select: () => ({
      in: () =>
        Promise.resolve({
          data: [{ id: 8, status: 'pending', expires_at: '2099-01-01T00:00:00Z' }],
          error: null,
        }),
    }),
  } as never);
  jest
    .mocked(supabase.from)
    .mockReturnValue({ select: () => ({ in: () => new Promise(() => {}) }) } as never);
  let applied: (value: unknown) => void = () => {};
  jest.mocked(supabase.rpc).mockReturnValue(
    new Promise((resolve) => {
      applied = resolve;
    }) as never,
  );
  function Chat({ ids }: { ids: number[] }) {
    const states = useProposalStates(ids);
    return <ProposalCard card={TARGETS} state={states.data?.get(8)} />;
  }
  await render(<Chat ids={[8]} />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Apply' }));

  await screen.rerender(<Chat ids={[8, 9]} />);
  await act(async () => applied({ data: 'applied', error: null }));

  expect(screen.getByText('Applied: 2,100 kcal and 150 g protein a day')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeOnTheScreen();
});

const LEGS = { name: 'Legs', type: null };
const SWAP = {
  from: 'Back squat',
  to: 'Leg press',
  sets: 3,
  target: { reps: { min: 10, max: 12 } },
  why: 'easier on the knee',
};
const PLAN: Card = {
  kind: 'workouts',
  id: 10,
  workouts: [
    {
      workout: LEGS,
      weekdays: [1, 4],
      swaps: [SWAP],
      removed: [{ name: 'Plank', why: 'done at home' }],
      added: [],
    },
    {
      workout: { name: 'Push', type: null },
      weekdays: [2],
      swaps: [],
      removed: [],
      added: [{ name: 'Leg curl', sets: 3, target: { reps: { min: 10, max: 12 } } }],
    },
  ],
};
const ALTERNATIVE: Card = {
  kind: 'alternative',
  id: 11,
  workout: LEGS,
  from: { name: 'Gym', position: 1 },
  to: 'Knee-safe',
  swaps: [SWAP],
  removed: [],
  added: [],
};
const SWITCH: Card = {
  kind: 'alternative_switch',
  id: 12,
  workout: LEGS,
  from: { name: 'Knee-safe', position: 2 },
  to: { name: null, position: 1 },
  back: ['Leg curl'],
  empty: false,
};

describe('changes to workouts and their alternatives', () => {
  it('shows each workout a change names, with what it swaps, leaves out and adds', async () => {
    await render(<ProposalCard card={PLAN} state={pending} />);

    expect(screen.getByText('2 workouts')).toBeOnTheScreen();
    expect(screen.getByText('Mon, Thu')).toBeOnTheScreen();
    expect(screen.getByText('Push')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Leg press instead of Back squat, 3 × 10–12 reps · easier on the knee'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Plank, Left out · done at home')).toBeOnTheScreen();
    expect(screen.getByLabelText('Leg curl, Added · 3 × 10–12 reps')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeOnTheScreen();
  });

  it('shows a change to one workout under its name, from today', async () => {
    await render(
      <ProposalCard
        card={{ ...PLAN, workouts: PLAN.workouts.slice(0, 1) } as Card}
        state={pending}
      />,
    );

    expect(screen.getByText('Legs')).toBeOnTheScreen();
    expect(screen.getByText('From today')).toBeOnTheScreen();
    expect(screen.queryByText('Mon, Thu')).not.toBeOnTheScreen();
  });

  it('sums up applied changes to several workouts', async () => {
    await render(<ProposalCard card={PLAN} state={{ ...pending, status: 'applied' }} />);

    expect(screen.getByText('Applied: changes to 2 workouts')).toBeOnTheScreen();
  });

  it('shows a new alternative made from the one in use, to use', async () => {
    await render(<ProposalCard card={ALTERNATIVE} state={pending} />);

    expect(screen.getByText('New alternative')).toBeOnTheScreen();
    expect(screen.getByLabelText('From Gym to Knee-safe')).toBeOnTheScreen();
    expect(
      screen.getByText('The other versions of Legs stay as they are, to switch back to.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Use it' })).toBeOnTheScreen();
  });

  it('names an alternative without a name by its place', async () => {
    const card = { ...ALTERNATIVE, from: { name: null, position: 1 } } as Card;
    await render(<ProposalCard card={card} state={pending} />);

    expect(screen.getByLabelText('From Alternative 1 to Knee-safe')).toBeOnTheScreen();
  });

  it('sums up an applied alternative by the one now in use', async () => {
    await render(<ProposalCard card={ALTERNATIVE} state={{ ...pending, status: 'applied' }} />);

    expect(screen.getByText('Applied: Legs now uses Knee-safe')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });

  it('shows a switch with what comes back, and that the one in use stays', async () => {
    await render(<ProposalCard card={SWITCH} state={pending} />);

    expect(screen.getByLabelText('From Knee-safe to Alternative 1')).toBeOnTheScreen();
    expect(
      screen.getByText('Leg curl comes back. Knee-safe is kept, to use again.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Switch' })).toBeOnTheScreen();
  });

  it('says that a switch to an alternative without exercises leaves the workout without any', async () => {
    const card = { ...SWITCH, back: [], empty: true } as Card;
    await render(<ProposalCard card={card} state={pending} />);

    expect(
      screen.getByText(
        'Alternative 1 has no exercises yet, so Legs will have none until you add some.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Knee-safe is kept, to use again.')).toBeOnTheScreen();
  });

  it('sums up an applied switch', async () => {
    await render(<ProposalCard card={SWITCH} state={{ ...pending, status: 'applied' }} />);

    expect(screen.getByText('Applied: Legs now uses Alternative 1')).toBeOnTheScreen();
  });
});

describe('a food log change', () => {
  it('shows each entry it moves and removes, on its day', async () => {
    await render(<ProposalCard card={FOOD_LOG} state={pending} />);

    expect(screen.getByRole('header')).toHaveTextContent('Food log');
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Pizza Margherita, Dinner instead of Lunch, 150 g, 399 kcal'),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Chocolate bar: Remove from snacks · 50 g · 268 kcal'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Keep as is' })).toBeOnTheScreen();
  });

  it('names the days of entries on more than one, and new grams', async () => {
    const card: Card = {
      kind: 'food_log',
      id: 10,
      changes: [
        {
          food: 'Rice',
          from: { day: TODAY, meal: 'lunch', grams: 200, kcal: 260 },
          to: { day: YESTERDAY, meal: 'lunch', grams: 100, kcal: 130 },
        },
      ],
    };
    await render(<ProposalCard card={card} state={pending} />);

    expect(screen.queryByText('Today')).not.toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'Rice, Lunch, Yesterday instead of Lunch, Today, 100 g instead of 200 g, 130 kcal',
      ),
    ).toBeOnTheScreen();
  });

  it('applies, folds into a line that sums it up, and undoes it', async () => {
    decides('applied');
    await render(<ProposalCard card={FOOD_LOG} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

    expect(supabase.rpc).toHaveBeenCalledWith(
      'decide_coach_proposal',
      expect.objectContaining({ proposal_id: 9, decision: 'apply' }),
    );
    expect(await screen.findByText('Applied: 2 changes to your food log')).toBeOnTheScreen();
    expect(
      screen.getByText('Pizza Margherita to dinner · Chocolate bar removed'),
    ).toBeOnTheScreen();

    decides('undone');
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(supabase.rpc).toHaveBeenLastCalledWith(
      'decide_coach_proposal',
      expect.objectContaining({ proposal_id: 9, decision: 'undo' }),
    );
    expect(await screen.findByText('Undone')).toBeOnTheScreen();
  });

  it('keeps the food log as it is', async () => {
    decides('kept');
    await render(<ProposalCard card={FOOD_LOG} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Keep as is' }));

    expect(await screen.findByText('Kept as it is')).toBeOnTheScreen();
  });

  it('sums up a change of grams and a move to another day', async () => {
    const card: Card = {
      kind: 'food_log',
      id: 11,
      changes: [
        {
          food: 'Rice',
          from: { day: TODAY, meal: 'lunch', grams: 200, kcal: 260 },
          to: { day: TODAY, meal: 'lunch', grams: 100, kcal: 130 },
        },
        {
          food: 'Soup',
          from: { day: TODAY, meal: 'dinner', grams: 300, kcal: 150 },
          to: { day: YESTERDAY, meal: 'dinner', grams: 300, kcal: 150 },
        },
      ],
    };
    await render(<ProposalCard card={card} state={{ ...pending, status: 'applied' }} />);

    expect(screen.getByText('Rice now 100 g · Soup to Yesterday')).toBeOnTheScreen();
  });

  it('names the day and the grams of an entry moved to another meal on another day', async () => {
    const card: Card = {
      kind: 'food_log',
      id: 12,
      changes: [
        {
          food: 'Pizza',
          from: { day: TODAY, meal: 'lunch', grams: 300, kcal: 798 },
          to: { day: YESTERDAY, meal: 'dinner', grams: 150, kcal: 399 },
        },
      ],
    };
    await render(<ProposalCard card={card} state={{ ...pending, status: 'applied' }} />);

    expect(screen.getByText('Pizza to dinner, Yesterday, 150 g')).toBeOnTheScreen();
  });

  it.each([
    ['BB035', 'This changed since — ask Bite again'],
    ['BB020', 'That day can no longer be changed'],
  ])('says why a change refused with %s cannot be applied, and may be kept', async (code, line) => {
    decides(null, code);
    await render(<ProposalCard card={FOOD_LOG} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByText(line)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Keep as is' })).toBeOnTheScreen();
  });

  it('no longer offers Undo once an entry changed since it was applied', async () => {
    decides(null, 'BB035');
    await render(<ProposalCard card={FOOD_LOG} state={{ ...pending, status: 'applied' }} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('This changed since — ask Bite again')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeOnTheScreen();
  });
});

it('offers nothing to decide when only to read', async () => {
  await render(<ProposalCard card={WORKOUT} state={pending} readOnly />);

  expect(screen.getByText('Lower body')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Keep as is' })).toBeNull();
});

it('offers no Undo when only to read', async () => {
  await render(
    <ProposalCard card={WORKOUT} state={{ status: 'applied', expired: false }} readOnly />,
  );

  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});

describe('a note change', () => {
  const knee = { category: 'injury', text: 'Left knee hurts on squats' } as const;
  const NOTE: Card = {
    kind: 'note',
    id: 12,
    from: { ...knee, reviewOn: '2026-11-20' },
    to: { ...knee, text: 'Left knee is a little sore on deep squats', reviewOn: '2026-12-04' },
  };
  const ARCHIVE: Card = { kind: 'note_archive', id: 13, ...knee, reason: 'The knee is fine again' };

  it('shows the text it changes, struck through, and the day to ask again', async () => {
    await render(<ProposalCard card={NOTE} state={pending} />);

    expect(screen.getByText('Change this note?')).toBeOnTheScreen();
    expect(screen.getByText('Injury')).toBeOnTheScreen();
    expect(screen.getByText('Left knee hurts on squats')).toBeOnTheScreen();
    expect(screen.getByText('Left knee is a little sore on deep squats')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Ask again: .+ instead of .+$/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Change note' })).toBeOnTheScreen();
    expect(screen.queryByText('From today')).not.toBeOnTheScreen();
  });

  it('shows only what changes', async () => {
    const card: Card = {
      kind: 'note',
      id: 14,
      from: { ...knee, reviewOn: '2026-11-20' },
      to: { ...knee, category: 'health', reviewOn: null },
    };
    await render(<ProposalCard card={card} state={pending} />);

    expect(screen.getByText('Injury → Health')).toBeOnTheScreen();
    expect(screen.getAllByText('Left knee hurts on squats')).toHaveLength(1);
    expect(screen.getByLabelText(/^Ask again: none instead of .+$/)).toBeOnTheScreen();
  });

  it('changes the note and folds into a line with Undo', async () => {
    decides('applied');
    await render(<ProposalCard card={NOTE} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Change note' }));

    expect(supabase.rpc).toHaveBeenCalledWith(
      'decide_coach_proposal',
      expect.objectContaining({ proposal_id: 12, decision: 'apply' }),
    );
    expect(await screen.findByText('Changed in notebook')).toBeOnTheScreen();
    expect(
      screen.getByText(/^Left knee is a little sore on deep squats · ask again .+$/),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });

  it('shows a note to move to past notes, with why', async () => {
    await render(<ProposalCard card={ARCHIVE} state={pending} />);

    expect(screen.getByText('Move to past notes?')).toBeOnTheScreen();
    expect(screen.getByText('Left knee hurts on squats')).toBeOnTheScreen();
    expect(screen.getByText('The knee is fine again')).toBeOnTheScreen();
    expect(
      screen.getByText("Bite's answers leave past notes out. You can restore it in the notebook."),
    ).toBeOnTheScreen();
  });

  it('moves the note and folds into a line with Undo', async () => {
    decides('applied');
    await render(<ProposalCard card={ARCHIVE} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Move' }));

    expect(await screen.findByText('Moved to past notes')).toBeOnTheScreen();
    expect(screen.getByText('Left knee hurts on squats')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });

  it('says when the notebook is too full to bring a note back', async () => {
    decides(null, 'BB046');
    await render(<ProposalCard card={ARCHIVE} state={{ ...pending, status: 'applied' }} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(
      await screen.findByText('Your notebook has 50 notes in use. Remove one to bring this back.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });

  it('keeps the note as it is', async () => {
    decides('kept');
    await render(<ProposalCard card={ARCHIVE} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Keep as is' }));

    expect(await screen.findByText('Kept as it is')).toBeOnTheScreen();
  });
});

describe('a recipe', () => {
  const RECIPE: Card = {
    kind: 'recipe',
    id: 14,
    name: 'Lentil soup',
    servings: 4,
    servingUnit: 'bowl',
    ingredients: [
      { name: 'Red lentils, dried', grams: 250, kcal: 850 },
      { name: 'Onion', grams: 110, kcal: 33, portion: { unit: 'piece', count: 1 } },
    ],
    serving: { grams: 387.5, kcal: 302.8, proteinG: 15.6, carbsG: 34.7, fatG: 8.6 },
  };

  it('shows its ingredients and what a serving adds, to save', async () => {
    await render(<ProposalCard card={RECIPE} state={pending} />);

    expect(screen.getByText('New recipe')).toBeOnTheScreen();
    expect(screen.getByText('4 bowls')).toBeOnTheScreen();
    expect(screen.getByText('Lentil soup')).toBeOnTheScreen();
    expect(screen.getByLabelText('Red lentils, dried, 250 g · 850 kcal')).toBeOnTheScreen();
    expect(screen.getByLabelText('Onion, 1 piece · 110 g · 33 kcal')).toBeOnTheScreen();
    expect(screen.getByText('1 bowl · 388 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('303 kcal')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save recipe' })).toBeOnTheScreen();
  });

  it('saves it and folds into a line with Undo', async () => {
    decides('applied');
    await render(<ProposalCard card={RECIPE} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Save recipe' }));

    expect(supabase.rpc).toHaveBeenCalledWith(
      'decide_coach_proposal',
      expect.objectContaining({ proposal_id: 14, decision: 'apply' }),
    );
    expect(await screen.findByText('Saved to your recipes')).toBeOnTheScreen();
    expect(screen.getByText('Lentil soup · 4 bowls · 303 kcal each')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });
});

describe('a change to a recipe', () => {
  const CHANGE: Card = {
    kind: 'recipe_change',
    id: 16,
    name: 'Big oat bowl',
    servings: 3,
    servingUnit: 'bowl',
    was: { name: 'Oat bowl', servings: 2 },
    ingredients: [
      { name: 'Oat flakes', grams: 80, kcal: 278.4, wasGrams: 100 },
      { name: 'Banana', grams: 120, kcal: 108, added: true },
    ],
    removed: ['Apple mash'],
    serving: { grams: 66.7, kcal: 128.8, proteinG: 4, carbsG: 22, fatG: 2 },
  };

  it('shows each change as it was and will be, to change it', async () => {
    await render(<ProposalCard card={CHANGE} state={pending} />);

    // The title, and the button that applies it.
    expect(screen.getAllByText('Change recipe')).toHaveLength(2);
    expect(screen.getByText('3 bowls')).toBeOnTheScreen();
    expect(screen.getByLabelText('Oat bowl → Big oat bowl')).toBeOnTheScreen();
    expect(screen.getByLabelText('Oat flakes, 100 g → 80 g · 278 kcal')).toBeOnTheScreen();
    expect(screen.getByLabelText('Banana, Added · 120 g · 108 kcal')).toBeOnTheScreen();
    expect(screen.getByLabelText('Apple mash, Left out')).toBeOnTheScreen();
    expect(screen.getByLabelText('Servings, 2 bowls → 3 bowls')).toBeOnTheScreen();
    expect(screen.getByText('Meals logged with it before keep their values.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Change recipe' })).toBeOnTheScreen();
  });

  it('changes it and folds into a line with Undo', async () => {
    decides('applied');
    await render(<ProposalCard card={CHANGE} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Change recipe' }));

    expect(supabase.rpc).toHaveBeenCalledWith(
      'decide_coach_proposal',
      expect.objectContaining({ proposal_id: 16, decision: 'apply' }),
    );
    expect(await screen.findByText('Recipe changed')).toBeOnTheScreen();
    expect(screen.getByText('Big oat bowl · 3 bowls · 129 kcal each')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });
});

describe('a change to the favourites', () => {
  const FAVOURITES: Card = {
    kind: 'favourites',
    id: 15,
    foods: [
      { name: 'Oat flakes', add: true, kcal: 372 },
      { name: 'Lentil soup', add: true, kcal: 303, serving: 'bowl' },
      { name: 'Milk chocolate', add: false, kcal: 536 },
    ],
  };

  it('shows the foods it adds and takes out', async () => {
    await render(<ProposalCard card={FAVOURITES} state={pending} />);

    expect(screen.getByText('Favourites')).toBeOnTheScreen();
    expect(screen.getByLabelText('Oat flakes, Add · 372 kcal per 100 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Lentil soup, Add · 303 kcal for 1 bowl')).toBeOnTheScreen();
    expect(screen.getByLabelText('Milk chocolate, Remove · 536 kcal per 100 g')).toBeOnTheScreen();
  });

  it('applies it and sums it up, with Undo', async () => {
    decides('applied');
    await render(<ProposalCard card={FAVOURITES} state={pending} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByText('Favourites changed')).toBeOnTheScreen();
    expect(screen.getByText('2 added, 1 removed')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });
});

describe('what Bite proposes as an assistant changes it (ADR 0211)', () => {
  const SETTINGS: Card = {
    kind: 'workouts',
    id: 31,
    workouts: [
      {
        workout: { name: 'Upper', type: null },
        weekdays: [2, 5],
        rename: 'Upper B',
        toWeekdays: [3, 6],
        adjusted: [
          {
            name: 'Bench press',
            sets: { from: 4, to: 4 },
            target: { from: { reps: { min: 6, max: 8 } }, to: { reps: { min: 4, max: 6 } } },
            restSeconds: { from: 120, to: 150 },
            setTargets: [
              { weightKg: 70, reps: 6, seconds: null },
              { weightKg: 72.5, reps: 5, seconds: null },
            ],
          },
        ],
        swaps: [],
        removed: [],
        added: [],
      },
    ],
  };

  it("shows a workout's new name, days, range, rest and own sets, as they were and will be", async () => {
    await render(<ProposalCard card={SETTINGS} state={pending} />);

    expect(screen.getByLabelText('Upper → Upper B')).toBeOnTheScreen();
    expect(screen.getByLabelText('Days: Tue, Fri → Wed, Sat')).toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'Bench press, 4 × 6–8 reps → 4 × 4–6 reps, Rest 2:00 → Rest 2:30, Your sets: 70 kg × 6, 72.5 kg × 5',
      ),
    ).toBeOnTheScreen();
  });

  it('shows the weight of today with the last one, to log', async () => {
    await render(
      <ProposalCard
        card={{
          kind: 'weight',
          id: 32,
          weightKg: 82.4,
          day: TODAY,
          last: { weightKg: 83.1, day: YESTERDAY },
        }}
        state={pending}
      />,
    );

    expect(screen.getByText('Weight')).toBeOnTheScreen();
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByText('82.4 kg')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Log it' })).toBeOnTheScreen();
  });

  it('sums up a logged weight', async () => {
    await render(
      <ProposalCard
        card={{ kind: 'weight', id: 32, weightKg: 82.4, day: TODAY, last: null }}
        state={{ ...pending, status: 'applied' }}
      />,
    );

    expect(screen.getByText('Applied: 82.4 kg logged today')).toBeOnTheScreen();
  });

  it('shows today’s measurements with the last of each, and body fat as estimated', async () => {
    await render(
      <ProposalCard
        card={{
          kind: 'measurements',
          id: 34,
          day: TODAY,
          values: [
            { kind: 'waist', value: 82, last: { value: 82.5, day: YESTERDAY } },
            { kind: 'upper_arm', value: 37, last: null },
          ],
          bodyFat: { value: 13.9, last: 14.1 },
        }}
        state={pending}
      />,
    );

    expect(screen.getByText('Measurements')).toBeOnTheScreen();
    expect(screen.getByText('82 cm')).toBeOnTheScreen();
    expect(screen.getByLabelText('was 82.5 cm')).toBeOnTheScreen();
    expect(screen.getByText('37 cm')).toBeOnTheScreen();
    expect(screen.getByText('13.9 %')).toBeOnTheScreen();
    expect(screen.getByLabelText('was 14.1 %')).toBeOnTheScreen();
    expect(screen.getByText(/worked out from your waist, neck and height/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Log them' })).toBeOnTheScreen();
  });

  it('sums up logged measurements', async () => {
    await render(
      <ProposalCard
        card={{
          kind: 'measurements',
          id: 34,
          day: TODAY,
          values: [{ kind: 'body_fat', value: 17, last: null }],
          bodyFat: null,
        }}
        state={{ ...pending, status: 'applied' }}
      />,
    );

    expect(screen.getByText('Applied: 1 measurement logged today')).toBeOnTheScreen();
  });

  it('shows a new workout with its days, sets and rest, to add', async () => {
    await render(
      <ProposalCard
        card={{
          kind: 'new_workout',
          id: 33,
          name: 'Upper',
          weekdays: [2, 5],
          exercises: [
            {
              name: 'Bench press',
              sets: 4,
              target: { reps: { min: 6, max: 8 } },
              restSeconds: 120,
            },
            { name: 'Rowing', sets: 1, target: { meters: 2000 }, restSeconds: 0 },
          ],
        }}
        state={pending}
      />,
    );

    expect(screen.getByText('New workout')).toBeOnTheScreen();
    expect(screen.getByText('Tue, Fri')).toBeOnTheScreen();
    expect(screen.getByLabelText('Bench press, 4 × 6–8 reps · Rest 2:00')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to plan' })).toBeOnTheScreen();
  });

  it('asks to archive a workout, saying its history stays', async () => {
    await render(
      <ProposalCard
        card={{ kind: 'workout_archive', id: 34, workout: { name: 'Legs', type: null } }}
        state={pending}
      />,
    );

    expect(screen.getByText('Archive Legs?')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeOnTheScreen();
  });
});
