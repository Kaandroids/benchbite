// The work of revenuecat-webhook (#434, ADR 0200): RevenueCat tells it of every purchase, renewal,
// cancellation, refund and transfer of premium. For each Benchbite account the event names, it
// reads the customer from RevenueCat and writes the plan the store gives, and it keeps each trial
// a store starts (ADR 0183). Sandbox purchases count as well, as App Review buys in the sandbox;
// only the App Store and Google Play give a plan, not RevenueCat's Test Store (ADR 0202).
import type { Database } from '../_shared/database.types.ts';
import { USER_ID } from '../_shared/ids.ts';
import { isObject, parseJson } from '../_shared/json.ts';
import { readBody } from '../_shared/request.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { type FetchSubscriber, storePlanOf } from './revenuecat.ts';
import { reportError, reportProblem } from '../_shared/reporting.ts';

export type RevenueCatContext = {
  /** A client with the service role, which writes the plans and the trials. */
  admin: Client;
  /** The Authorization header RevenueCat is set to send, in full. */
  authorization: string | undefined;
  fetchSubscriber: FetchSubscriber | undefined;
};

/** An event is a few KB; the rest is refused unread. */
const MAX_BODY = 64 * 1024;

/** The channels of a trial a store starts. */
type StoreChannel = Exclude<Database['public']['Enums']['trial_channel'], 'by_hand'>;

/**
 * The stores a trial is kept for, by the event's name of each: the same as STORES in revenuecat.ts,
 * which give a plan (ADR 0202). A store is added to both.
 */
const TRIAL_CHANNELS = new Map<string, StoreChannel>([
  ['APP_STORE', 'app_store'],
  ['PLAY_STORE', 'play_store'],
]);

/** Whether two texts are equal, in a time that does not tell how much of them is. */
async function sameText(a: string, b: string): Promise<boolean> {
  const digest = (text: string) =>
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then((d) => new Uint8Array(d));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

/**
 * The Benchbite accounts an event is about: the customer's ids, now and before, and for a transfer
 * both sides, as the purchases leave one account and reach another.
 */
export function userIdsOf(event: Record<string, unknown>): string[] {
  const ids = [
    event.app_user_id,
    event.original_app_user_id,
    ...texts(event.aliases),
    ...texts(event.transferred_from),
    ...texts(event.transferred_to),
  ];
  return [
    ...new Set(
      ids
        .filter((id): id is string => typeof id === 'string' && USER_ID.test(id))
        .map((id) => id.toLowerCase()),
    ),
  ];
}

/** The trial an event reports, if it is about one a store started for a Benchbite account. */
export function trialOf(
  event: Record<string, unknown>,
): { userId: string; channel: StoreChannel; startedAt: Date; transaction: string } | undefined {
  if (event.period_type !== 'TRIAL') return undefined;
  const channel = TRIAL_CHANNELS.get(String(event.store));
  const userId = event.app_user_id;
  const purchasedAt = event.purchased_at_ms;
  const transaction = event.original_transaction_id;
  if (
    !channel ||
    typeof userId !== 'string' ||
    !USER_ID.test(userId) ||
    typeof purchasedAt !== 'number' ||
    typeof transaction !== 'string' ||
    !transaction
  ) {
    return undefined;
  }
  return { userId: userId.toLowerCase(), channel, startedAt: new Date(purchasedAt), transaction };
}

/**
 * Answers 200 once the event is written, or has nothing to write; any other answer makes RevenueCat
 * send it again, five times over about an hour and a half, which a failure here should.
 */
export async function handleRevenueCatEvent(
  req: Request,
  { admin, authorization, fetchSubscriber }: RevenueCatContext,
): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  if (!authorization || !fetchSubscriber) {
    console.error('REVENUECAT_WEBHOOK_AUTHORIZATION or REVENUECAT_SECRET_KEY is not set');
    reportProblem('REVENUECAT_WEBHOOK_AUTHORIZATION or REVENUECAT_SECRET_KEY is not set');
    return new Response(null, { status: 500 });
  }
  if (!(await sameText(req.headers.get('authorization') ?? '', authorization))) {
    return new Response(null, { status: 401 });
  }
  const body = await readBody(req, MAX_BODY);
  if (body === undefined) return new Response(null, { status: 413 });
  const parsed = parseJson(body);
  const event = isObject(parsed) && isObject(parsed.event) ? parsed.event : undefined;
  if (!event || typeof event.type !== 'string') return new Response(null, { status: 400 });
  // The dashboard's test, about no customer of ours.
  if (event.type === 'TEST') return new Response(null, { status: 200 });

  const trial = trialOf(event);
  if (trial) {
    const { error } = await admin.rpc('record_trial', {
      user_id: trial.userId,
      channel: trial.channel,
      started_at: trial.startedAt.toISOString(),
      store_transaction: trial.transaction,
    });
    if (error) {
      logError('Recording a store trial failed', error);
      return new Response(null, { status: 500 });
    }
  }

  for (const userId of userIdsOf(event)) {
    let plan;
    try {
      plan = storePlanOf(await fetchSubscriber(userId));
    } catch (error) {
      console.error('Reading a customer from RevenueCat failed', {
        type: event.type,
        message: error instanceof Error ? error.message : String(error),
      });
      reportError('Reading a customer from RevenueCat failed', error);
      return new Response(null, { status: 500 });
    }
    if (plan.plan === 'granted') continue;
    const { error } =
      plan.plan === 'free'
        ? await admin.rpc('end_store_plan', { user_id: userId })
        : await admin.rpc('apply_store_plan', {
            user_id: userId,
            plan: plan.plan,
            billing: plan.billing,
            starts: plan.starts.toISOString(),
            ends: plan.ends.toISOString(),
          });
    if (error) {
      logError('Writing the plan from the store failed', error);
      return new Response(null, { status: 500 });
    }
  }
  return new Response(null, { status: 200 });
}
