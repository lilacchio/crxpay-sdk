import { describe, it, expect, vi } from 'vitest';
import { SignedCache } from '../storage/signed-cache.js';
import type { Subscription } from '@crxpay/types';

const RUNTIME_ID = 'test-extension-id-abc123';
const API_KEY = 'crxpay_pub_test12345';

function makeSubscription(overrides: Partial<Subscription> = {}): Subscription {
  const entitlements = overrides.entitlements ?? [{ identifier: 'pro', expiresAt: null }];
  return {
    status: 'active',
    isActive: true,
    isInGracePeriod: false,
    currentPeriodEnd: new Date('2025-12-31T00:00:00Z'),
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    hasEntitlement: (id) => entitlements.some((e) => e.identifier === id),
    entitlements,
    _cachedAt: new Date(),
    _source: 'network',
    ...overrides,
  };
}

describe('SignedCache', () => {
  describe('write + read roundtrip', () => {
    it('reads back a written subscription', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      const sub = makeSubscription();
      await cache.write(sub);
      const result = await cache.read();
      expect(result).not.toBeNull();
      expect(result!.subscription.status).toBe('active');
      expect(result!.subscription.isActive).toBe(true);
    });

    it('restores Date objects from ISO strings', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      const periodEnd = new Date('2025-12-31T00:00:00Z');
      const trialEnd = new Date('2025-06-01T00:00:00Z');
      await cache.write(makeSubscription({ currentPeriodEnd: periodEnd, trialEnd }));
      const result = await cache.read();
      expect(result!.subscription.currentPeriodEnd).toEqual(periodEnd);
      expect(result!.subscription.trialEnd).toEqual(trialEnd);
    });

    it('reconstructs hasEntitlement() function', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      const sub = makeSubscription({
        entitlements: [
          { identifier: 'pro', expiresAt: null },
          { identifier: 'ai_features', expiresAt: null },
        ],
      });
      await cache.write(sub);
      const result = await cache.read();
      expect(result!.subscription.hasEntitlement('pro')).toBe(true);
      expect(result!.subscription.hasEntitlement('ai_features')).toBe(true);
      expect(result!.subscription.hasEntitlement('unknown')).toBe(false);
    });

    it('marks _source as cache on read', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());
      const result = await cache.read();
      expect(result!.subscription._source).toBe('cache');
    });

    it('handles null optional fields', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      const sub = makeSubscription({
        currentPeriodEnd: null,
        trialEnd: null,
        pausedAt: null,
        entitlements: [],
      });
      await cache.write(sub);
      const result = await cache.read();
      expect(result!.subscription.currentPeriodEnd).toBeNull();
      expect(result!.subscription.trialEnd).toBeNull();
      expect(result!.subscription.entitlements).toHaveLength(0);
    });
  });

  describe('tamper detection', () => {
    it('returns null when data is tampered', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());

      // Manually tamper with the stored data
      const stored = await chrome.storage.local.get('crxpay_subscription_v1');
      const entry = stored['crxpay_subscription_v1'] as Record<string, unknown>;
      const tampered = JSON.parse(entry.data as string);
      tampered.status = 'none'; // attacker tries to downgrade
      entry.data = JSON.stringify(tampered);
      await chrome.storage.local.set({ crxpay_subscription_v1: entry });

      const result = await cache.read();
      expect(result).toBeNull();
    });

    it('returns null when signature is tampered', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());

      const stored = await chrome.storage.local.get('crxpay_subscription_v1');
      const entry = stored['crxpay_subscription_v1'] as Record<string, unknown>;
      entry.sig = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='; // invalid sig
      await chrome.storage.local.set({ crxpay_subscription_v1: entry });

      const result = await cache.read();
      expect(result).toBeNull();
    });

    it('returns null when timestamp is tampered', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());

      const stored = await chrome.storage.local.get('crxpay_subscription_v1');
      const entry = stored['crxpay_subscription_v1'] as Record<string, unknown>;
      entry.ts = 0; // attacker resets timestamp (sig covers ts, so this fails)
      await chrome.storage.local.set({ crxpay_subscription_v1: entry });

      const result = await cache.read();
      expect(result).toBeNull();
    });

    it('is key-scoped — different API key cannot read cache', async () => {
      const cacheA = new SignedCache(RUNTIME_ID, 'crxpay_pub_key_A');
      const cacheB = new SignedCache(RUNTIME_ID, 'crxpay_pub_key_B');

      await cacheA.write(makeSubscription());
      const result = await cacheB.read();
      // Different signing key → HMAC verify fails → null
      expect(result).toBeNull();
    });
  });

  describe('staleness', () => {
    it('isStale is false for a freshly written entry', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());
      const result = await cache.read();
      expect(result!.isStale).toBe(false);
    });

    it('isStale is true for an entry older than 4 hours', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());

      // Backdate the timestamp by 5 hours (but keep the sig intact via re-signing)
      // We need a fresh cache instance to re-sign with the old ts
      const stored = await chrome.storage.local.get('crxpay_subscription_v1');
      const entry = stored['crxpay_subscription_v1'] as Record<string, unknown>;
      // Manually backdate: write a new entry with old ts (won't be valid sig though)
      // Instead, use Date.now mock
      const fiveHoursAgo = Date.now() - 5 * 60 * 60 * 1000;
      vi.spyOn(Date, 'now').mockReturnValue(fiveHoursAgo);
      await cache.write(makeSubscription());
      vi.restoreAllMocks();

      const result = await cache.read();
      expect(result!.isStale).toBe(true);
    });
  });

  describe('empty cache', () => {
    it('returns null when no cache exists', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      const result = await cache.read();
      expect(result).toBeNull();
    });

    it('returns null for malformed cache entry', async () => {
      await chrome.storage.local.set({ crxpay_subscription_v1: { garbage: true } });
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      const result = await cache.read();
      expect(result).toBeNull();
    });
  });

  describe('invalidate', () => {
    it('removes cache entry', async () => {
      const cache = new SignedCache(RUNTIME_ID, API_KEY);
      await cache.write(makeSubscription());
      await cache.invalidate();
      const result = await cache.read();
      expect(result).toBeNull();
    });
  });
});
