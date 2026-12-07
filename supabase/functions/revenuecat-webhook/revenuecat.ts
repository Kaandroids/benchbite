// What RevenueCat holds of a customer, read from its REST API (v1), and the plan it gives (#434,
// ADR 0200). The webhook asks for it on every event rather than trusting the event, as RevenueCat
// advises: events can come twice, late or out of order, and the customer is always current.
import { isObject } from '../_shared/json.ts';

/** The entitlement the store products give, as RevenueCat's project names it. */
export const ENTITLEMENT = 'premium';

/** A customer as GET /v1/subscribers/{id} gives it, in the parts the plan is read from. */
export type Subscriber = {
  entitlements: Record<string, unknown>;
  subscriptions: Record<string, unknown>;
};

/** Reads what RevenueCat holds of the customer `appUserId`; throws when it cannot. */
export type FetchSubscriber = (appUserId: string) => Promise<Subscriber>;

/** A FetchSubscriber that asks RevenueCat's API with the project's secret key. */
export function subscriberFetcher(secretKey: string): FetchSubscriber {
  return async (appUserId) => {
    const response = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
      { headers: { Authorization: `Bearer ${secretKey}` }, signal: AbortSignal.timeout(15_000) },
    );
    if (!response.ok) throw new Error(`RevenueCat answered ${response.status}`);
    const body: unknown = await response.json();
    const subscriber = isObject(body) ? body.subscriber : undefined;
    if (!isObject(subscriber)) throw new Error('RevenueCat gave no subscriber');
    return {
      entitlements: isObject(subscriber.entitlements) ? subscriber.entitlements : {},
      subscriptions: isObject(subscriber.subscriptions) ? subscriber.subscriptions : {},
    };
  };
}

/**
 * The plan the store gives a user: its current or last period, the free plan for none, or nothing
 * to write for premium RevenueCat's dashboard granted, which no store bills, to a user who has no
 * store subscription.
 */
export type StorePlan =
  | { plan: 'trial' | 'premium'; billing: 'monthly' | 'yearly'; starts: Date; ends: Date }
  | { plan: 'free' }
  | { plan: 'granted' };

/** The products of premium granted in RevenueCat's dashboard, rather than bought in a store. */
const GRANTED = 'rc_promo_';

/**
 * The stores whose subscriptions give a plan, as RevenueCat's API names them. Any other, as
 * RevenueCat's Test Store, whose purchases cost nothing, gives none (ADR 0202). The same stores
 * as TRIAL_CHANNELS in handler.ts, by the API's names: a store is added to both.
 */
const STORES = new Set(['app_store', 'play_store']);

/** Whether a subscription was bought in one of the stores that give a plan. */
function fromStore(subscription: unknown): subscription is Record<string, unknown> {
  return (
    isObject(subscription) &&
    typeof subscription.store === 'string' &&
    STORES.has(subscription.store)
  );
}

/**
 * How a product is billed, from its id: `com.benchbite.app.premium.yearly` in the App Store,
 * `premium:yearly` (the subscription and its base plan) in Google Play.
 */
export function billingOf(productId: string): 'monthly' | 'yearly' | undefined {
  const match = /(?:^|[.:_-])(monthly|yearly)$/.exec(productId);
  return match ? (match[1] as 'monthly' | 'yearly') : undefined;
}

function dateOf(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** The end of a period: its expiry, or the store's grace for a failed renewal if that is later. */
function endOf(expires: Date, grace: Date | undefined): Date {
  return grace && grace > expires ? grace : expires;
}

/**
 * The plan of the user's store subscription that ends last, read from the subscriptions rather
 * than the entitlement; none without one. Google Play lists a subscription without its base plan,
 * which names the billing then.
 */
function latestStorePlan(subscriber: Subscriber): StorePlan | undefined {
  let latest: (StorePlan & { plan: 'trial' | 'premium' }) | undefined;
  for (const [productId, subscription] of Object.entries(subscriber.subscriptions)) {
    if (productId.startsWith(GRANTED) || !fromStore(subscription)) continue;
    const basePlan = subscription.product_plan_identifier;
    const billing =
      billingOf(productId) ?? (typeof basePlan === 'string' ? billingOf(basePlan) : undefined);
    const starts = dateOf(subscription.purchase_date);
    const expires = dateOf(subscription.expires_date);
    if (!billing || !starts || !expires) continue;
    const ends = endOf(expires, dateOf(subscription.grace_period_expires_date));
    if (!latest || ends > latest.ends) {
      latest = {
        plan: subscription.period_type === 'trial' ? 'trial' : 'premium',
        billing,
        starts,
        ends,
      };
    }
  }
  return latest;
}

/**
 * The plan of the premium entitlement: the trial while the store's period is one, premium
 * otherwise, from its latest purchase until it expires, or the store's grace for a failed renewal
 * ends, whichever is later. An entitlement that has expired is still given, and ends the plan.
 * One granted in RevenueCat's dashboard, which may last for good, shows instead of a store
 * subscription the user has too, whose plan is then given; without one, the grant is left to
 * RevenueCat, as plans are given by hand with give_plan(). Only the App Store and Google Play
 * count: an entitlement from another store gives the plan of a subscription from those, or the free
 * plan. Throws for an entitlement the plan cannot be read from, such as a product of unknown
 * billing.
 */
export function storePlanOf(subscriber: Subscriber): StorePlan {
  const entitlement = subscriber.entitlements[ENTITLEMENT];
  if (!isObject(entitlement)) return { plan: 'free' };
  const productId = entitlement.product_identifier;
  if (typeof productId === 'string' && productId.startsWith(GRANTED)) {
    return latestStorePlan(subscriber) ?? { plan: 'granted' };
  }
  const starts = dateOf(entitlement.purchase_date);
  const expires = dateOf(entitlement.expires_date);
  const grace = dateOf(entitlement.grace_period_expires_date);
  if (typeof productId !== 'string' || !starts || !expires) {
    throw new Error('The premium entitlement has no product or period');
  }
  // Google Play's subscriptions are listed without their base plan.
  const subscription = subscriber.subscriptions[productId.split(':')[0]];
  // An entitlement from another store, as the Test Store, gives nothing; a subscription the user
  // has in a store that counts still does.
  if (!fromStore(subscription)) return latestStorePlan(subscriber) ?? { plan: 'free' };
  const billing = billingOf(productId);
  if (!billing) throw new Error(`A product of unknown billing: ${productId}`);
  const trial = subscription.period_type === 'trial';
  return { plan: trial ? 'trial' : 'premium', billing, starts, ends: endOf(expires, grace) };
}
