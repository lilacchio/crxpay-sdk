/**
 * Web transport — direct HTTP against the crxpay public API.
 *
 * Used wherever there's no chrome.runtime — marketing pages, customer center,
 * test-mode demos. State is held in this transport instance (no service
 * worker), so changes propagate by polling syncSubscription() after a
 * checkout completes (the consumer can call it from a window 'focus' event).
 *
 * The web transport never touches chrome.storage and never opens checkout in a
 * new tab via chrome.tabs.create — instead it returns the URL and lets the
 * consumer do `window.open()` or `window.location.href = …`.
 */
import type { Subscription, Offerings } from '@crxpay/types';
import type { Transport } from './types.js';

interface WebTransportConfig {
  apiKey: string;
  apiBase?: string;
  mode?: 'live' | 'test';
  /** Email of the current customer, if known. Required for getSubscription. */
  customerEmail?: string;
  /** Where Stripe Checkout should redirect on success / cancel. */
  successUrl?: string;
  cancelUrl?: string;
  /** When true, openCheckout returns the URL instead of navigating. */
  returnCheckoutUrl?: boolean;
  /** Fetch implementation — overridden in tests. */
  fetchImpl?: typeof fetch;
}

const DEFAULT_API_BASE = 'https://api.crxpay.io';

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

function paidStatuses(s: Subscription['status']): boolean {
  return s === 'active' || s === 'trialing';
}

export function createWebTransport(cfg: WebTransportConfig): Transport {
  const apiBase = cfg.apiBase ?? DEFAULT_API_BASE;
  const fetchImpl = cfg.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const mode = cfg.mode ?? 'live';

  const listeners = new Set<(sub: Subscription) => void>();
  const paidListeners = new Set<(sub: Subscription) => void>();
  let lastSnapshot: Subscription | null = null;
  let customerToken: string | null = null;

  async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${cfg.apiKey}`);
    headers.set('X-CrxPay-Mode', mode);
    if (customerToken) headers.set('X-Customer-Token', customerToken);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetchImpl(`${apiBase}${path}`, { ...init, headers });
  }

  /** Notify subscribers and fire onPaid on a not-paid → paid transition. */
  function emitChange(next: Subscription) {
    const wasPaid = lastSnapshot ? paidStatuses(lastSnapshot.status) : false;
    const isPaid = paidStatuses(next.status);
    lastSnapshot = next;
    for (const fn of listeners) {
      try { fn(next); } catch { /* listener bug — don't break the channel */ }
    }
    if (!wasPaid && isPaid) {
      for (const fn of paidListeners) {
        try { fn(next); } catch { /* same */ }
      }
    }
  }

  return {
    async getSubscription() {
      // Web has no signed cache; getSubscription is just a network read.
      return this.syncSubscription();
    },
    async syncSubscription() {
      if (!cfg.customerEmail) {
        const fallback = unknownSubscription();
        emitChange(fallback);
        return fallback;
      }
      const res = await authedFetch('/v1/sdk/subscription/sync', {
        method: 'POST',
        body: JSON.stringify({ email: cfg.customerEmail }),
      });
      if (!res.ok) {
        const fallback = unknownSubscription();
        emitChange(fallback);
        return fallback;
      }
      const data = await res.json() as Subscription & { customerToken?: string };
      if (data.customerToken) customerToken = data.customerToken;
      // hasEntitlement comes back as missing across the wire; rebuild it.
      const sub: Subscription = {
        ...data,
        hasEntitlement: (id: string) => data.entitlements?.some((e) => e.identifier === id) ?? false,
        _cachedAt: new Date(),
        _source: 'network',
      };
      emitChange(sub);
      return sub;
    },
    async getOfferings() {
      const res = await authedFetch('/v1/sdk/offerings');
      if (!res.ok) throw new Error(`[crxpay] offerings fetch failed (${res.status})`);
      return await res.json() as Offerings;
    },
    async openCheckout(priceId?: string) {
      const res = await authedFetch('/v1/sdk/checkout', {
        method: 'POST',
        body: JSON.stringify({
          priceId,
          successUrl: cfg.successUrl ?? `${globalThis.location?.href ?? ''}`,
          cancelUrl: cfg.cancelUrl ?? `${globalThis.location?.href ?? ''}`,
          email: cfg.customerEmail,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(`[crxpay] checkout failed: ${err.error ?? res.status}`);
      }
      const { url } = await res.json() as { url: string };
      if (cfg.returnCheckoutUrl) {
        // Caller wants the URL — useful for "Open in new tab" buttons.
        (globalThis as { __crxpayLastCheckoutUrl?: string }).__crxpayLastCheckoutUrl = url;
        return;
      }
      if (typeof globalThis.window !== 'undefined') {
        globalThis.window.location.href = url;
      }
    },
    async openBillingPortal() {
      if (!cfg.customerEmail) {
        throw new Error('[crxpay] customerEmail required for billing portal');
      }
      const res = await authedFetch('/v1/sdk/portal', {
        method: 'POST',
        body: JSON.stringify({
          email: cfg.customerEmail,
          returnUrl: globalThis.location?.href ?? '',
        }),
      });
      if (!res.ok) throw new Error(`[crxpay] portal failed (${res.status})`);
      const { url } = await res.json() as { url: string };
      if (typeof globalThis.window !== 'undefined') globalThis.window.location.href = url;
    },
    async identify(opts) {
      const res = await authedFetch('/v1/sdk/identify', {
        method: 'POST',
        body: JSON.stringify(opts),
      });
      if (!res.ok) throw new Error(`[crxpay] identify failed (${res.status})`);
      const data = await res.json() as { customerToken?: string };
      if (data.customerToken) customerToken = data.customerToken;
    },
    onSubscriptionChange(fn) {
      listeners.add(fn);
      if (lastSnapshot) {
        try { fn(lastSnapshot); } catch { /* swallow */ }
      }
      return () => listeners.delete(fn) as unknown as void;
    },
    onPaid(fn) {
      paidListeners.add(fn);
      return () => paidListeners.delete(fn) as unknown as void;
    },
  };
}
