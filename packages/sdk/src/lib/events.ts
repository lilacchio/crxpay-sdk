/**
 * UI-context event bus for subscription transitions.
 *
 * The background service worker owns the state machine. On every transition
 * it broadcasts a CRXPAY_EVENT_TRANSITION message. This bus installs a single
 * chrome.runtime.onMessage listener and fans out to per-event callback sets,
 * plus a module-level "last known subscription" used by the sync
 * hasEntitlement() helper.
 *
 * Registration is idempotent — the first subscribe installs the listener,
 * subsequent calls reuse it.
 */
import type { Subscription, SubscriptionStatus } from '@crxpay/types';
import { isCrxPayEvent } from '../messaging/protocol.js';

export type TransitionEvent = SubscriptionStatus | 'paid';
export type TransitionListener = (subscription: Subscription) => void;

const listeners = new Map<TransitionEvent, Set<TransitionListener>>();
let installed = false;
let lastSnapshot: Subscription | null = null;

function install() {
  if (installed) return;
  installed = true;
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

  chrome.runtime.onMessage.addListener((msg) => {
    if (!isCrxPayEvent(msg)) return;

    if (msg.type === 'CRXPAY_EVENT_TRANSITION') {
      lastSnapshot = rehydrate(msg.subscription);
      fire(msg.to, lastSnapshot);
      const paidStates: SubscriptionStatus[] = ['active', 'trialing'];
      if (paidStates.includes(msg.to) && !paidStates.includes(msg.from)) {
        fire('paid', lastSnapshot);
      }
    } else if (msg.type === 'CRXPAY_EVENT_PAID') {
      // Legacy: pre-transition event. Keep snapshot fresh but don't double-fire
      // the 'paid' event since CRXPAY_EVENT_TRANSITION will also arrive.
      lastSnapshot = rehydrate(msg.subscription);
    }
  });
}

function fire(event: TransitionEvent, sub: Subscription) {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(sub);
    } catch {
      // Listener errors must not break other listeners or the message channel.
    }
  }
}

/**
 * Cache serialization strips function properties (hasEntitlement). Rebuild them
 * so consumers of the broadcast event see a fully-typed Subscription.
 */
function rehydrate(sub: Subscription): Subscription {
  const entitlements = sub.entitlements ?? [];
  return {
    ...sub,
    hasEntitlement: (id: string) => entitlements.some((e) => e.identifier === id),
    currentPeriodEnd: toDate(sub.currentPeriodEnd),
    renewsAt: toDate(sub.renewsAt),
    graceUntil: toDate(sub.graceUntil),
    trialEnd: toDate(sub.trialEnd),
    pausedAt: toDate(sub.pausedAt),
    _cachedAt: toDate(sub._cachedAt) ?? new Date(),
    entitlements: entitlements.map((e) => ({
      identifier: e.identifier,
      expiresAt: toDate(e.expiresAt),
    })),
  } as Subscription;
}

function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  return v instanceof Date ? v : new Date(v);
}

/** Seed the snapshot from a getSubscription() response so sync reads work pre-event. */
export function _updateSnapshot(sub: Subscription): void {
  lastSnapshot = sub;
}

/** Last Subscription observed by this context, or null if none yet. */
export function _readSnapshot(): Subscription | null {
  return lastSnapshot;
}

export const events = {
  on(event: TransitionEvent, fn: TransitionListener): () => void {
    install();
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(fn);
    return () => events.off(event, fn);
  },

  off(event?: TransitionEvent, fn?: TransitionListener): void {
    if (!event) {
      listeners.clear();
      return;
    }
    const set = listeners.get(event);
    if (!set) return;
    if (!fn) {
      set.clear();
      return;
    }
    set.delete(fn);
  },
};

/** Test-only: reset the bus between tests. */
export function _resetEventsForTests(): void {
  listeners.clear();
  installed = false;
  lastSnapshot = null;
}
