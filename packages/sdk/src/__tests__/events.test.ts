/**
 * Tests for the Phase 2 event bus + sync hasEntitlement.
 *
 * The bus lives in the UI/content context — it installs one
 * chrome.runtime.onMessage listener and fans out to per-event callback sets.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Subscription, SubscriptionStatus } from '@crxpay/types';
import { events, _resetEventsForTests, _updateSnapshot, _readSnapshot } from '../lib/events.js';

type MessageListener = (msg: unknown) => void;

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

function installChromeStub() {
  const handlers: MessageListener[] = [];
  globalThis.chrome = {
    runtime: {
      onMessage: {
        addListener: (fn) => { handlers.push(fn); },
        _fire: (msg) => handlers.forEach((h) => h(msg)),
      },
      sendMessage: vi.fn().mockResolvedValue(undefined),
    },
  };
  return { fire: (msg: unknown) => globalThis.chrome.runtime.onMessage._fire(msg) };
}

function makeSub(status: SubscriptionStatus, entitlements: string[] = []): Subscription {
  return {
    status,
    isActive: status === 'active' || status === 'trialing',
    isInGracePeriod: status === 'past_due',
    currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
    renewsAt: new Date(Date.now() + 30 * 86400_000),
    graceUntil: null,
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    hasEntitlement: (id) => entitlements.includes(id),
    entitlements: entitlements.map((identifier) => ({ identifier, expiresAt: null })),
    _cachedAt: new Date(),
    _source: 'network',
  };
}

describe('events bus', () => {
  beforeEach(() => {
    _resetEventsForTests();
  });

  it('fires status-specific listeners when a matching TRANSITION arrives', () => {
    const stub = installChromeStub();
    const onActive = vi.fn();
    const onCanceled = vi.fn();
    events.on('active', onActive);
    events.on('canceled', onCanceled);

    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION',
      from: 'none',
      to: 'active',
      subscription: makeSub('active', ['pro']),
    });

    expect(onActive).toHaveBeenCalledTimes(1);
    expect(onCanceled).not.toHaveBeenCalled();
  });

  it('fires the synthetic "paid" event on not-paid → paid transitions', () => {
    const stub = installChromeStub();
    const onPaid = vi.fn();
    events.on('paid', onPaid);

    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION',
      from: 'none',
      to: 'trialing',
      subscription: makeSub('trialing'),
    });

    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it('does NOT fire "paid" on paid → paid (e.g. trialing → active)', () => {
    const stub = installChromeStub();
    const onPaid = vi.fn();
    events.on('paid', onPaid);

    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION',
      from: 'trialing',
      to: 'active',
      subscription: makeSub('active'),
    });

    expect(onPaid).not.toHaveBeenCalled();
  });

  it('returned unsubscribe removes the listener', () => {
    const stub = installChromeStub();
    const fn = vi.fn();
    const unsub = events.on('active', fn);
    unsub();

    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION',
      from: 'none', to: 'active',
      subscription: makeSub('active'),
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it('off(event) clears all listeners for that event only', () => {
    const stub = installChromeStub();
    const a = vi.fn();
    const b = vi.fn();
    events.on('active', a);
    events.on('canceled', b);
    events.off('active');

    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION', from: 'none', to: 'active',
      subscription: makeSub('active'),
    });
    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION', from: 'active', to: 'canceled',
      subscription: makeSub('canceled'),
    });

    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('updates the snapshot read by hasEntitlement on each transition', () => {
    const stub = installChromeStub();
    events.on('active', () => {});  // install listener

    expect(_readSnapshot()).toBeNull();

    stub.fire({
      type: 'CRXPAY_EVENT_TRANSITION', from: 'none', to: 'active',
      subscription: makeSub('active', ['pro', 'team']),
    });

    const snap = _readSnapshot();
    expect(snap?.entitlements.map((e) => e.identifier)).toEqual(['pro', 'team']);
  });

  it('_updateSnapshot seeds state pre-event for first-boot sync reads', () => {
    _updateSnapshot(makeSub('active', ['pro']));
    expect(_readSnapshot()?.entitlements[0].identifier).toBe('pro');
  });
});
