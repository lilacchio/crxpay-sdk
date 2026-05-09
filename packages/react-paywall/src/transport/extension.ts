/**
 * Extension transport — proxies through @crxpay/sdk's background context.
 *
 * The SDK's UI module already forwards every call via
 * chrome.runtime.sendMessage to the background worker, where the cache and
 * state machine live. We just wrap it in our Transport contract and translate
 * its Result envelopes into thrown errors / resolved values.
 *
 * This file dynamically imports `@crxpay/sdk` so that the same bundle can run
 * on the web (without chrome.runtime) — the import only happens on contexts
 * where the SDK is reachable.
 */
import type { Subscription, Offerings } from '@crxpay/types';
import type { Transport } from './types.js';

type Result<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

interface SdkCrxPay {
  getSubscription: () => Promise<Result<Subscription>>;
  syncSubscription: () => Promise<Result<Subscription>>;
  getOfferings: () => Promise<Result<Offerings>>;
  openCheckout: (priceId?: string) => Promise<Result<void>>;
  openBillingPortal: () => Promise<Result<void>>;
  identify: (opts: { email?: string; externalUserId?: string }) => Promise<Result<void>>;
  on: (
    event: 'paid' | 'active' | 'trialing' | 'canceled' | 'expired' | 'past_due' | 'recovered' | 'paused',
    fn: (sub: Subscription) => void,
  ) => () => void;
  onPaid: { addListener: (fn: (sub: Subscription) => void) => () => void };
  ready: () => Promise<Subscription>;
}

let sdkPromise: Promise<SdkCrxPay> | null = null;
async function loadSdk(): Promise<SdkCrxPay> {
  if (!sdkPromise) {
    sdkPromise = import('@crxpay/sdk').then((m) => (m as unknown as { CrxPay: SdkCrxPay }).CrxPay);
  }
  return sdkPromise;
}

function unwrap<T>(res: Result<T>): T {
  if (res.ok) return res.data;
  throw new Error(`[crxpay] ${res.error.code}: ${res.error.message}`);
}

export function createExtensionTransport(): Transport {
  return {
    async getSubscription() {
      const sdk = await loadSdk();
      return unwrap(await sdk.getSubscription());
    },
    async syncSubscription() {
      const sdk = await loadSdk();
      return unwrap(await sdk.syncSubscription());
    },
    async getOfferings() {
      const sdk = await loadSdk();
      return unwrap(await sdk.getOfferings());
    },
    async openCheckout(priceId) {
      const sdk = await loadSdk();
      unwrap(await sdk.openCheckout(priceId));
    },
    async openBillingPortal() {
      const sdk = await loadSdk();
      unwrap(await sdk.openBillingPortal());
    },
    async identify(opts) {
      const sdk = await loadSdk();
      unwrap(await sdk.identify(opts));
    },
    onSubscriptionChange(fn) {
      // Subscribe to every transition the state machine can emit. The SDK
      // also broadcasts a synthetic 'paid' event on any not-paid → paid
      // transition, but onSubscriptionChange should fire on *any* state
      // change, so we wire all individual transitions.
      let cleanup: Array<() => void> = [];
      const events = ['active', 'trialing', 'canceled', 'expired', 'past_due', 'recovered', 'paused'] as const;
      void loadSdk().then((sdk) => {
        for (const ev of events) cleanup.push(sdk.on(ev, fn));
        // Push the initial snapshot to the listener so consumers don't have
        // to call getSubscription() themselves on mount.
        sdk.ready().then(fn).catch(() => { /* unknown subscription is fine */ });
      });
      return () => {
        for (const c of cleanup) c();
        cleanup = [];
      };
    },
    onPaid(fn) {
      let unsub: (() => void) | null = null;
      void loadSdk().then((sdk) => {
        unsub = sdk.onPaid.addListener(fn);
      });
      return () => unsub?.();
    },
  };
}
