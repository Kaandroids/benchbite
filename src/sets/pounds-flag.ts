/**
 * Whether workouts follow the profile's unit of weight (#794, ADR 0188). Off until every place that
 * shows or takes a workout's weight does, the watch and Bite too, so that a profile of pounds from
 * the onboarding never sees two units at once; the last part of #794 turns it on with the
 * settings' Units. A module of its own, so that a test can turn it on.
 */
export const POUNDS_IN_WORKOUTS: boolean = false;
