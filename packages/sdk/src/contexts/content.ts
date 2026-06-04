/**
 * @crxpay/sdk/content
 * Content script context entry point.
 * All calls are proxied through the background service worker
 * (MV3 forbids cross-origin fetch from content scripts).
 */
import type { Subscription, Offerings } from '@crxpay/types';
import type { Result } from '../types.js';
import { onPaid } from '../lib/on-paid.js';

async function sendToBackground<T>(
  message: { type: string; [key: string]: unknown }
): Promise<Result<T>> {
  try {
    const response = await chrome.runtime.sendMessage(message);
    // The background's handleMessage already returns a Result<T>. Pass it
    // through verbatim instead of re-wrapping it — double-wrapping hid backend
    // errors and made `subscription.status` read as undefined in content scripts.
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

export const CrxPay = {
  async getSubscription(): Promise<Result<Subscription>> {
    return sendToBackground<Subscription>({ type: 'CRXPAY_GET_SUBSCRIPTION' });
  },

  /** Force network refresh, bypassing the local cache. Use after checkout completes. */
  async syncSubscription(): Promise<Result<Subscription>> {
    return sendToBackground<Subscription>({ type: 'CRXPAY_SYNC_SUBSCRIPTION' });
  },

  /** Fetch current offerings (products + prices) configured in the dashboard. */
  async getOfferings(): Promise<Result<Offerings>> {
    return sendToBackground<Offerings>({ type: 'CRXPAY_GET_OFFERINGS' });
  },

  async identify(opts: { email?: string; externalUserId?: string } | string): Promise<Result<void>> {
    const n = typeof opts === 'string' ? { email: opts } : opts;
    return sendToBackground<void>({ type: 'CRXPAY_IDENTIFY', email: n.email, externalUserId: n.externalUserId });
  },

  /** Set customer attributes for analytics segmentation. */
  async setAttributes(attributes: Record<string, string>): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_SET_ATTRIBUTES', attributes });
  },

  /** Open Stripe Checkout in a new tab. Pass priceId to skip the paywall. */
  async openCheckout(priceId?: string): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_CHECKOUT', priceId });
  },

  /** One-time purchase. Alias for `openCheckout(priceId)` — backend picks payment mode from the price type. */
  async purchase(priceId: string): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_PURCHASE', priceId });
  },

  /**
   * Post-purchase upsell. Given the id of a package the customer just bought,
   * returns the linked recurring package or null (no upsell configured, or
   * customer already has an active sub).
   */
  async showUpsell(opts: { afterSku: string }): Promise<Result<import('@crxpay/types').OfferingPackage | null>> {
    return sendToBackground<import('@crxpay/types').OfferingPackage | null>({
      type: 'CRXPAY_SHOW_UPSELL', afterSku: opts.afterSku,
    });
  },

  /** Start a free trial on the given plan. See CrxPay.startTrial() in UI context for details. */
  async startTrial(opts: { plan: string }): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_OPEN_CHECKOUT', priceId: opts.plan });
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

  async logout(): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_LOGOUT' });
  },

  /** Activate a license key on this install. See UI context docs for details. */
  async activateKey(
    key: string,
    opts: { deviceFingerprint?: string } = {},
  ): Promise<Result<{ seat: { used: number; of: number }; expiresAt: string | null }>> {
    return sendToBackground({ type: 'CRXPAY_ACTIVATE_KEY', key, deviceFingerprint: opts.deviceFingerprint });
  },

  /** Release this install's seat. */
  async deactivateKey(key: string): Promise<Result<void>> {
    return sendToBackground<void>({ type: 'CRXPAY_DEACTIVATE_KEY', key });
  },

  /** Fires when the subscription transitions into a paid state (active / trialing). */
  onPaid,
};
