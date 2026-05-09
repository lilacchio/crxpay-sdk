/**
 * @crxpay/sdk (main)
 * Popup / options / sidepanel context entry point.
 *
 * All calls are proxied through the background service worker via
 * chrome.runtime.sendMessage. The UI context does not hold config or cache —
 * the background worker is the single source of truth. Call
 * CrxPay.configure(...) from '@crxpay/sdk/background' in your service worker.
 */
import type { Subscription, Offerings } from '@crxpay/types';
import type { Result } from '../types.js';
import { onPaid } from '../lib/on-paid.js';
import { events, _updateSnapshot, _readSnapshot } from '../lib/events.js';
import type { TransitionEvent, TransitionListener } from '../lib/events.js';

async function sendToBackground<T>(
  message: { type: string; [key: string]: unknown }
): Promise<Result<T>> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as Result<T> | T;
    if (response && typeof response === 'object' && 'ok' in response) {
      return response as Result<T>;
    }
    return { ok: true, data: response as T };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: 'EXTENSION_CONTEXT_INVALID',
        message: err instanceof Error ? err.message : 'Unknown error',
      },
    };
  }
}

let readyPromise: Promise<Subscription> | null = null;

export const CrxPay = {
  /** Returns the current subscription state. Reads from signed cache in background, falls back to network. */
  async getSubscription(): Promise<Result<Subscription>> {
    const res = await sendToBackground<Subscription>({ type: 'CRXPAY_GET_SUBSCRIPTION' });
    if (res.ok) _updateSnapshot(res.data);
    return res;
  },

  /**
   * Resolves once the background has the first subscription snapshot ready
   * (from signed cache on hot start, or network on cold start). Guaranteed
   * never to reject — on total failure resolves with an `unknown`-status
   * Subscription so UIs can render a default state instead of crashing.
   *
   * Subsequent calls return the cached promise, so calling `ready()` in
   * multiple components is free.
   */
  ready(): Promise<Subscription> {
    if (readyPromise) return readyPromise;
    readyPromise = (async () => {
      const res = await sendToBackground<Subscription>({ type: 'CRXPAY_GET_SUBSCRIPTION' });
      if (res.ok) {
        _updateSnapshot(res.data);
        return res.data;
      }
      return unknownSubscription();
    })();
    return readyPromise;
  },

  /**
   * Subscribe to subscription state transitions. Fires when the background
   * state machine transitions into `event` (e.g. `active`, `past_due`,
   * `canceled`, `recovered`, `expired`, `paused`, `trialing`). The special
   * `paid` event fires on any not-paid → paid transition.
   *
   * Returns an unsubscribe function for convenience.
   */
  on(event: TransitionEvent, fn: TransitionListener): () => void {
    return events.on(event, fn);
  },

  /** Remove listeners. Omit both args to clear everything. */
  off(event?: TransitionEvent, fn?: TransitionListener): void {
    events.off(event, fn);
  },

  /**
   * Synchronous entitlement check — reads from the last-known snapshot
   * without awaiting background. Returns `false` until `ready()` has
   * resolved at least once; after that, stays in sync with broadcast
   * transition events.
   *
   * Use this for 0ms feature gating in hot paths (content scripts reacting
   * to DOM events, popup render). Use `getSubscription()` when you need a
   * guaranteed-fresh read.
   */
  hasEntitlement(identifier: string): boolean {
    const snap = _readSnapshot();
    if (!snap) return false;
    return snap.entitlements.some((e) => e.identifier === identifier);
  },

  /**
   * Open the configured hosted paywall in a new tab. Optionally prefilter to
   * a specific plan. Falls back to `openCheckout()` on the background side
   * if no paywall is configured for the extension.
   */
  async showPaywall(opts: { plan?: string; coupon?: string } = {}): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_SHOW_PAYWALL', plan: opts.plan, coupon: opts.coupon });
  },

  /** Force network refresh, bypassing the local cache. Use after checkout completes. */
  async syncSubscription(): Promise<Result<Subscription>> {
    const res = await sendToBackground<Subscription>({ type: 'CRXPAY_SYNC_SUBSCRIPTION' });
    if (res.ok) _updateSnapshot(res.data);
    return res;
  },

  /** Fetch current offerings (products + prices) configured in the dashboard. */
  async getOfferings(): Promise<Result<Offerings>> {
    return sendToBackground<Offerings>({ type: 'CRXPAY_GET_OFFERINGS' });
  },

  /**
   * Associate the current install with an identity. Equivalent to
   * RevenueCat's logIn(). Accepts an email, an externalUserId (for
   * extensions that already have their own auth), or both.
   *
   * Back-compat: `identify('user@x.com')` is shorthand for
   * `identify({ email: 'user@x.com' })`.
   */
  async identify(opts: { email?: string; externalUserId?: string } | string): Promise<Result<void>> {
    const n = typeof opts === 'string' ? { email: opts } : opts;
    return sendToBackground<void>({ type: 'CRXPAY_IDENTIFY', email: n.email, externalUserId: n.externalUserId });
  },

  /** Set arbitrary key-value attributes on the customer for analytics segmentation. */
  async setAttributes(attributes: Record<string, string>): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_SET_ATTRIBUTES', attributes });
  },

  /** Open Stripe Checkout in a new tab. Pass priceId to skip the paywall. */
  async openCheckout(priceId?: string): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_CHECKOUT', priceId });
  },

  /**
   * One-time purchase — lifetime unlocks, add-ons, bundles. Identical to
   * `openCheckout(priceId)`; the backend chooses `mode: 'payment'` vs
   * `mode: 'subscription'` from the price's configured type. Kept as a
   * distinct method so `crxpay.purchase('price_lifetime')` reads clearly
   * in consumer code.
   */
  async purchase(priceId: string): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_PURCHASE', priceId });
  },

  /**
   * Post-purchase upsell. Given something the customer just bought (crxpay
   * price id, Stripe price id, or crxpay product id), returns the linked
   * recurring package to render as an upgrade offer — or null when no upsell
   * is configured or the customer already has an active/trialing subscription.
   */
  async showUpsell(opts: { afterSku: string }): Promise<Result<import('@crxpay/types').OfferingPackage | null>> {
    return sendToBackground<import('@crxpay/types').OfferingPackage | null>({
      type: 'CRXPAY_SHOW_UPSELL', afterSku: opts.afterSku,
    });
  },

  /**
   * Start a free trial on the given plan. Alias for `openCheckout(plan)` —
   * trial length and card-required behavior are configured on the price in
   * the crxpay dashboard and applied by the backend at session creation.
   * Explicit helper so consumer code reads `crxpay.startTrial({ plan })`
   * instead of a checkout call that happens to hit a trial price.
   */
  async startTrial(opts: { plan: string }): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_CHECKOUT', priceId: opts.plan });
  },

  /**
   * Preview the proration for switching to a different plan, without
   * committing the change. Returns `amountDue` in the smallest currency unit
   * (cents for USD). Use the result to render a "you'll be charged $X today"
   * confirmation before calling `changePlan()`.
   */
  async previewPlanChange(newPriceId: string) {
    return sendToBackground<{
      amountDue: number; amountRemaining: number; currency: string;
      prorationDate: number;
      lines: Array<{ description: string | null; amount: number; currency: string; proration: boolean; periodStart: number | null; periodEnd: number | null }>;
    }>({ type: 'CRXPAY_PREVIEW_PLAN_CHANGE', newPriceId });
  },

  /**
   * Switch the active subscription to `newPriceId` with proration. Stripe
   * issues a prorated invoice immediately; the SDK polls for the resulting
   * webhook so `getSubscription()` reflects the new plan within a few seconds.
   */
  async changePlan(newPriceId: string) {
    return sendToBackground<{ ok: boolean; processorSubscriptionId: string; status: string }>({
      type: 'CRXPAY_CHANGE_PLAN', newPriceId,
    });
  },

  /** Open the Stripe Customer Portal for subscription management. */
  async openBillingPortal(): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_PORTAL' });
  },

  /** Open the hosted trial signup page. */
  async openTrialPage(): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_TRIAL' });
  },

  /** Open the hosted login page for existing paid users. */
  async openLoginPage(): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_LOGIN' });
  },

  /** Clears local auth, cache, and installId. Equivalent to RevenueCat's logOut(). */
  async logout(): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_LOGOUT' });
  },

  /**
   * Activate a license key on this install. Consumes one seat on the key and
   * grants the linked product's entitlements. The SDK pre-validates the key's
   * format offline, so mistypes never reach the network.
   */
  async activateKey(
    key: string,
    opts: { deviceFingerprint?: string } = {},
  ): Promise<Result<{ seat: { used: number; of: number }; expiresAt: string | null }>> {
    return sendToBackground({ type: 'CRXPAY_ACTIVATE_KEY', key, deviceFingerprint: opts.deviceFingerprint });
  },

  /** Release this install's seat. Entitlements are revoked on next subscription read. */
  async deactivateKey(key: string): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_DEACTIVATE_KEY', key });
  },

  /**
   * Fires when the subscription transitions into a paid state (active / trialing).
   * Useful for unlocking UI immediately after checkout completes, without polling.
   *
   * @example
   *   CrxPay.onPaid.addListener((sub) => {
   *     showThankYouToast();
   *     if (sub.hasEntitlement('pro')) enablePro();
   *   });
   */
  onPaid,
};

function unknownSubscription(): Subscription {
  return {
    status: 'unknown',
    isActive: false,
    isInGracePeriod: false,
    currentPeriodEnd: null,
    renewsAt: null,
    graceUntil: null,
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    hasEntitlement: () => false,
    entitlements: [],
    _cachedAt: new Date(),
    _source: 'cache',
  };
}

/** Test-only: clear the memoized ready() promise so tests can re-run boot flow. */
export function _resetReadyForTests(): void {
  readyPromise = null;
}
