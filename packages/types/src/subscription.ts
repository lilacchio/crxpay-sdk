import type { Entitlement } from './entitlement.js';

export type { Entitlement };

export type SubscriptionStatus =
  | 'none'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'recovered'
  | 'paused'
  | 'expired'
  | 'unknown';

export interface SubscriptionDiscount {
  /** Developer-authored code (e.g. 'WINBACK30') */
  code: string;
  type: 'percentage' | 'fixed' | 'first_n_months';
  /** Percent (1–100), cents off, or free months — depends on `type`. */
  amount: number;
  /** When the discount stops applying. Null = for the lifetime of the subscription. */
  endsAt: Date | null;
}

export interface Subscription {
  status: SubscriptionStatus;
  isActive: boolean;
  isInGracePeriod: boolean;
  currentPeriodEnd: Date | null;
  renewsAt: Date | null;
  graceUntil: Date | null;
  cancelAtPeriodEnd: boolean;
  trialEnd: Date | null;
  pausedAt: Date | null;
  /** Active coupon applied to the current subscription, if any. */
  discount?: SubscriptionDiscount | null;
  /**
   * License-key seat usage, set only when this subscription is backed by an
   * activated license on the current install. `used` counts all installs that
   * have activated the same key; `of` is the seat cap.
   */
  seat?: { used: number; of: number };
  hasEntitlement: (identifier: string) => boolean;
  entitlements: Entitlement[];
  _cachedAt: Date;
  _source: 'cache' | 'network';
}

export type SubscriptionEvent =
  | 'subscription.created'
  | 'subscription.updated'
  | 'subscription.cancelled'
  | 'subscription.expired'
  | 'subscription.payment_failed'
  | 'subscription.payment_recovered'
  | 'subscription.trial_ending'
  | 'subscription.paused'
  | 'subscription.resumed'
  | 'purchase.completed'
  | 'purchase.refunded'
  | 'customer.installed';
