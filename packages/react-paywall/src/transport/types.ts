/**
 * Transport — abstract surface that the components + hooks call into.
 *
 * Two implementations live in this folder:
 *   - extension.ts — talks to @crxpay/sdk's background context via
 *     chrome.runtime.sendMessage. The background worker owns the cache and
 *     state machine; the components just observe.
 *   - web.ts — talks to the public crxpay API directly (used on marketing
 *     demos, customer center, anywhere outside an extension).
 *
 * Components do NOT reach into chrome.* or window.fetch directly. They go
 * through this transport so behaviour stays consistent across contexts.
 */
import type { Subscription, Offerings, OfferingPackage } from '@crxpay/types';

export interface Transport {
  /** Read the current subscription. Cached locally; the implementation chooses freshness. */
  getSubscription(): Promise<Subscription>;
  /** Force-refresh from the network, bypassing any cache. */
  syncSubscription(): Promise<Subscription>;
  /** Fetch the current offerings (products + prices). */
  getOfferings(): Promise<Offerings>;
  /** Open Stripe Checkout. priceId optional (omit → opens hosted paywall). */
  openCheckout(priceId?: string): Promise<void>;
  /** Open the Stripe Billing Portal. */
  openBillingPortal(): Promise<void>;
  /** Tag the customer with an email + optional external user id. */
  identify(opts: { email?: string; externalUserId?: string }): Promise<void>;
  /**
   * Subscribe to subscription updates. Implementations can fire on every cache
   * write, every state transition, or both. The unsubscribe callback must
   * detach all listeners installed by this call.
   */
  onSubscriptionChange(fn: (sub: Subscription) => void): () => void;
  /** Fires on a not-paid → paid transition. Convenience over onSubscriptionChange. */
  onPaid(fn: (sub: Subscription) => void): () => void;
}

/** Detect what context the bundle is running in. */
export type TransportContext = 'extension' | 'web';

export function detectContext(): TransportContext {
  if (typeof globalThis !== 'undefined') {
    const cr = (globalThis as { chrome?: { runtime?: { id?: string } } }).chrome;
    if (cr?.runtime?.id) return 'extension';
  }
  return 'web';
}

/** Re-export package type for component prop annotations. */
export type { Subscription, Offerings, OfferingPackage };
