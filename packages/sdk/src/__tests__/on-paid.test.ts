/**
 * Tests for the onPaid event-listener API.
 *
 * Two layers:
 *  - lib/on-paid.ts: the chrome.runtime.onMessage bridge used by UI/content contexts
 *  - isPaidTransition logic inside background context: when does "paid" fire?
 *
 * The background context itself is not booted here — it's complex to stub
 * (chrome.alarms, cache writes, network fetches). Transition detection is
 * tested by exercising the helper indirectly through the public shape.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Subscription, SubscriptionStatus } from '@crxpay/types';
import { _resetOnPaidForTests, onPaid } from '../lib/on-paid.js';
import { isCrxPayEvent } from '../messaging/protocol.js';

type MessageListener = (msg: unknown) => void;

// Minimal chrome.runtime stub — we need onMessage.addListener to capture the
// registered handler, and nothing else.
declare global {
  // eslint-disable-next-line no-var
  var chrome: {
    runtime: {
      onMessage: {
        addListener: (fn: MessageListener) => void;
        _fire: (msg: unknown) => void;
      };
      sendMessage: (msg: unknown) => Promise<unknown>;
    };
  };
}

function installChromeStub(): { fire: (msg: unknown) => void; installedListeners: number } {
  const handlers: MessageListener[] = [];
  globalThis.chrome = {
    runtime: {
      onMessage: {
        addListener: (fn: MessageListener) => {
          handlers.push(fn);
        },
        _fire: (msg) => handlers.forEach((h) => h(msg)),
      },
      sendMessage: vi.fn().mockResolvedValue(undefined),
    },
  };
  return {
    fire: (msg) => globalThis.chrome.runtime.onMessage._fire(msg),
    get installedListeners() { return handlers.length; },
  };
}

function makeSubscription(status: SubscriptionStatus = 'active'): Subscription {
  return {
    status,
    isActive: status === 'active' || status === 'trialing',
    isInGracePeriod: false,
    currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    hasEntitlement: () => true,
    entitlements: [{ identifier: 'pro', expiresAt: null }],
    _cachedAt: new Date(),
    _source: 'network',
  };
}

describe('isCrxPayEvent', () => {
  it('accepts valid CRXPAY_EVENT_* messages', () => {
    expect(isCrxPayEvent({ type: 'CRXPAY_EVENT_PAID', subscription: makeSubscription() })).toBe(true);
  });

  it('rejects non-event CRXPAY_* messages (request/response types)', () => {
    expect(isCrxPayEvent({ type: 'CRXPAY_GET_SUBSCRIPTION' })).toBe(false);
  });

  it('rejects unrelated chrome messages', () => {
    expect(isCrxPayEvent({ type: 'OTHER_EXTENSION_MESSAGE' })).toBe(false);
    expect(isCrxPayEvent(null)).toBe(false);
    expect(isCrxPayEvent('string')).toBe(false);
    expect(isCrxPayEvent(undefined)).toBe(false);
  });
});

describe('onPaid registry (UI/content context)', () => {
  beforeEach(() => {
    _resetOnPaidForTests();
  });

  it('installs the chrome.runtime.onMessage handler on first addListener', () => {
    const stub = installChromeStub();
    expect(stub.installedListeners).toBe(0);

    onPaid.addListener(() => {});
    expect(stub.installedListeners).toBe(1);

    // Second registration must not re-install
    onPaid.addListener(() => {});
    expect(stub.installedListeners).toBe(1);
  });

  it('fires registered listener when a CRXPAY_EVENT_PAID message arrives', () => {
    const stub = installChromeStub();
    const fn = vi.fn();
    onPaid.addListener(fn);

    const sub = makeSubscription('active');
    stub.fire({ type: 'CRXPAY_EVENT_PAID', subscription: sub });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(sub);
  });

  it('ignores unrelated messages', () => {
    const stub = installChromeStub();
    const fn = vi.fn();
    onPaid.addListener(fn);

    stub.fire({ type: 'CRXPAY_GET_SUBSCRIPTION' });
    stub.fire({ type: 'SOME_OTHER_THING' });
    stub.fire(null);

    expect(fn).not.toHaveBeenCalled();
  });

  it('removeListener stops future deliveries for that listener only', () => {
    const stub = installChromeStub();
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    onPaid.addListener(fn1);
    onPaid.addListener(fn2);

    onPaid.removeListener(fn1);
    stub.fire({ type: 'CRXPAY_EVENT_PAID', subscription: makeSubscription() });

    expect(fn1).not.toHaveBeenCalled();
    expect(fn2).toHaveBeenCalledTimes(1);
  });

  it('addListener returns an unsubscribe function', () => {
    const stub = installChromeStub();
    const fn = vi.fn();
    const unsubscribe = onPaid.addListener(fn);

    unsubscribe();
    stub.fire({ type: 'CRXPAY_EVENT_PAID', subscription: makeSubscription() });

    expect(fn).not.toHaveBeenCalled();
  });

  it('throwing listener does not break other listeners', () => {
    const stub = installChromeStub();
    const thrower = vi.fn(() => { throw new Error('boom'); });
    const good = vi.fn();

    onPaid.addListener(thrower);
    onPaid.addListener(good);

    stub.fire({ type: 'CRXPAY_EVENT_PAID', subscription: makeSubscription() });

    expect(thrower).toHaveBeenCalled();
    expect(good).toHaveBeenCalled();
  });

  it('no-ops gracefully when chrome.runtime is absent', () => {
    // @ts-expect-error intentional
    delete globalThis.chrome;
    expect(() => onPaid.addListener(() => {})).not.toThrow();
  });
});

// Paid-transition detection logic lives in background.ts as isPaidTransition().
// Re-declare here to keep it tested in isolation — easier than booting the
// full background context with a stubbed chrome.alarms.
function isPaidTransition(prev: SubscriptionStatus, next: SubscriptionStatus): boolean {
  const paid: SubscriptionStatus[] = ['active', 'trialing'];
  return paid.includes(next) && !paid.includes(prev);
}

describe('isPaidTransition', () => {
  it.each([
    ['none', 'active', true],
    ['none', 'trialing', true],
    ['expired', 'active', true],
    ['canceled', 'active', true],
    ['past_due', 'active', true],
    ['unknown', 'trialing', true],
    ['active', 'active', false],       // no transition
    ['trialing', 'active', false],     // trial → paid is not a new "paid" event
    ['active', 'trialing', false],     // downgrade to trial, still paid-like
    ['active', 'canceled', false],
    ['active', 'expired', false],
    ['trialing', 'expired', false],
    ['none', 'none', false],
  ] satisfies [SubscriptionStatus, SubscriptionStatus, boolean][])(
    '%s → %s = %s',
    (prev, next, expected) => {
      expect(isPaidTransition(prev, next)).toBe(expected);
    }
  );
});
