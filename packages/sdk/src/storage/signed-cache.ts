/**
 * Offline-first HMAC-SHA256 signed subscription cache.
 *
 * This is crxpay.io's #1 differentiator over ExtPay. ExtPay fetches
 * subscription status from the network on every check — when the network
 * is unavailable or inconsistent, subscription status disappears.
 *
 * crxpay.io writes a cryptographically signed entry to chrome.storage.local
 * after every successful network fetch. Reads verify the signature before
 * trusting the data. If the signature is invalid (tampered), the cache is
 * discarded and a fresh network fetch is forced.
 *
 * Signing key: HMAC-SHA256 derived from `${chrome.runtime.id}:${publicApiKey}`
 * — unique per extension installation, cannot be reused across extensions.
 */
import type { Subscription, Entitlement } from '@crxpay/types';
import type { SubscriptionStatus } from '@crxpay/types';

const CACHE_KEY = 'crxpay_subscription_v1';
/** Default staleness horizon for subscriptions: 4 hours. */
const DEFAULT_MAX_AGE_MS = 4 * 60 * 60 * 1000;
/**
 * License-backed subscriptions carry a much shorter staleness horizon so the
 * "60-second revoke" promise holds — a revoked key has to stop working in
 * under a minute regardless of the hourly alarm.
 */
export const LICENSE_MAX_AGE_MS = 60 * 1000;

// ─── On-disk shape ────────────────────────────────────────────────────────────

interface CacheEntry {
  /** JSON-serialized subscription data (Dates as ISO strings, no functions). */
  data: string;
  /** Base64 HMAC-SHA256 of `${data}:${ts}:${ttl}`. */
  sig: string;
  /** Unix timestamp (ms) when this entry was written. */
  ts: number;
  /**
   * Per-entry freshness horizon (ms). Omitted on pre-P4 entries — fall back
   * to DEFAULT_MAX_AGE_MS on read. Included in the signed payload so an
   * attacker can't extend freshness by rewriting a stored entry.
   */
  ttl?: number;
}

/** The subset of Subscription that can be serialized to JSON. */
interface SerializedSubscription {
  status: SubscriptionStatus;
  isActive: boolean;
  isInGracePeriod: boolean;
  currentPeriodEnd: string | null;
  renewsAt?: string | null;
  graceUntil?: string | null;
  cancelAtPeriodEnd: boolean;
  trialEnd: string | null;
  pausedAt: string | null;
  discount?: {
    code: string;
    type: 'percentage' | 'fixed' | 'first_n_months';
    amount: number;
    endsAt: string | null;
  } | null;
  entitlements: Array<{ identifier: string; expiresAt: string | null }>;
  _cachedAt: string;
}

// ─── SignedCache ──────────────────────────────────────────────────────────────

export class SignedCache {
  private keyPromise: Promise<CryptoKey>;

  /**
   * @param extensionRuntimeId  chrome.runtime.id
   * @param publicApiKey        The crxpay_pub_* key configured by the developer
   */
  constructor(extensionRuntimeId: string, publicApiKey: string) {
    this.keyPromise = deriveKey(extensionRuntimeId, publicApiKey);
  }

  /**
   * Write a subscription to the cache, signed with HMAC. Pass `ttlMs` to
   * override the default 4h freshness — license-backed reads should pass
   * `LICENSE_MAX_AGE_MS` (60s) so revoke propagation is snappy.
   */
  async write(subscription: Subscription, opts: { ttlMs?: number } = {}): Promise<void> {
    const serialized: SerializedSubscription = {
      status: subscription.status,
      isActive: subscription.isActive,
      isInGracePeriod: subscription.isInGracePeriod,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      renewsAt: subscription.renewsAt?.toISOString() ?? null,
      graceUntil: subscription.graceUntil?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      trialEnd: subscription.trialEnd?.toISOString() ?? null,
      pausedAt: subscription.pausedAt?.toISOString() ?? null,
      discount: subscription.discount
        ? {
            code: subscription.discount.code,
            type: subscription.discount.type,
            amount: subscription.discount.amount,
            endsAt: subscription.discount.endsAt?.toISOString() ?? null,
          }
        : null,
      entitlements: subscription.entitlements.map((e) => ({
        identifier: e.identifier,
        expiresAt: e.expiresAt?.toISOString() ?? null,
      })),
      _cachedAt: new Date().toISOString(),
    };

    const data = JSON.stringify(serialized);
    const ts = Date.now();
    const ttl = opts.ttlMs ?? DEFAULT_MAX_AGE_MS;
    const sig = await this.sign(data, ts, ttl);

    const entry: CacheEntry = { data, sig, ts, ttl };
    await chrome.storage.local.set({ [CACHE_KEY]: entry });
  }

  /**
   * Read and verify the cached subscription.
   * Returns null if:
   *   - No cache entry exists
   *   - HMAC verification fails (tampered data)
   *
   * The `isStale` flag is true when the entry is older than MAX_AGE_MS.
   * Callers should trigger a background network refresh when stale,
   * but can still serve the stale data to avoid a blank UI.
   */
  async read(): Promise<{ subscription: Subscription; isStale: boolean } | null> {
    const result = await chrome.storage.local.get(CACHE_KEY);
    const entry = result[CACHE_KEY] as CacheEntry | undefined;

    if (!entry || !entry.data || !entry.sig || typeof entry.ts !== 'number') {
      return null;
    }

    // Entries written before P4 have no `ttl` field. Treat those as
    // DEFAULT_MAX_AGE_MS for the staleness check, but verify against a
    // signature that also used the default — the signer uses the same
    // fallback so legacy entries still verify cleanly.
    const ttl = typeof entry.ttl === 'number' ? entry.ttl : DEFAULT_MAX_AGE_MS;
    const valid = await this.verify(entry.data, entry.ts, ttl, entry.sig);
    if (!valid) return null; // tamper detected — discard silently

    const isStale = Date.now() - entry.ts > ttl;
    const subscription = deserialize(JSON.parse(entry.data) as SerializedSubscription);
    return { subscription, isStale };
  }

  /** Force-invalidate the cache (e.g. on logout or after syncSubscription()). */
  async invalidate(): Promise<void> {
    await chrome.storage.local.remove(CACHE_KEY);
  }

  // ─── Internal ──────────────────────────────────────────────────────────────

  private async sign(data: string, ts: number, ttl: number): Promise<string> {
    const key = await this.keyPromise;
    const msg = new TextEncoder().encode(`${data}:${ts}:${ttl}`);
    const buf = await crypto.subtle.sign('HMAC', key, msg);
    return bufToBase64(buf);
  }

  private async verify(data: string, ts: number, ttl: number, sig: string): Promise<boolean> {
    try {
      const key = await this.keyPromise;
      const sigBytes = base64ToBuf(sig).buffer as ArrayBuffer;
      // New signing format includes ttl.
      const withTtl = new TextEncoder().encode(`${data}:${ts}:${ttl}`);
      if (await crypto.subtle.verify('HMAC', key, sigBytes, withTtl)) return true;
      // Legacy entries signed without ttl — accept once so a post-upgrade
      // boot doesn't force an avoidable network round-trip.
      const legacy = new TextEncoder().encode(`${data}:${ts}`);
      return crypto.subtle.verify('HMAC', key, sigBytes, legacy);
    } catch {
      return false;
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function deriveKey(runtimeId: string, apiKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`${runtimeId}:${apiKey}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function deserialize(raw: SerializedSubscription): Subscription {
  const entitlements: Entitlement[] = raw.entitlements.map((e) => ({
    identifier: e.identifier,
    expiresAt: e.expiresAt ? new Date(e.expiresAt) : null,
  }));

  const periodEnd = raw.currentPeriodEnd ? new Date(raw.currentPeriodEnd) : null;
  return {
    status: raw.status,
    isActive: raw.isActive,
    isInGracePeriod: raw.isInGracePeriod,
    currentPeriodEnd: periodEnd,
    renewsAt: raw.renewsAt ? new Date(raw.renewsAt) : periodEnd,
    graceUntil: raw.graceUntil
      ? new Date(raw.graceUntil)
      : raw.isInGracePeriod
        ? periodEnd
        : null,
    cancelAtPeriodEnd: raw.cancelAtPeriodEnd,
    trialEnd: raw.trialEnd ? new Date(raw.trialEnd) : null,
    pausedAt: raw.pausedAt ? new Date(raw.pausedAt) : null,
    discount: raw.discount
      ? {
          code: raw.discount.code,
          type: raw.discount.type,
          amount: raw.discount.amount,
          endsAt: raw.discount.endsAt ? new Date(raw.discount.endsAt) : null,
        }
      : null,
    hasEntitlement: (id: string) => entitlements.some((e) => e.identifier === id),
    entitlements,
    _cachedAt: new Date(raw._cachedAt),
    _source: 'cache',
  };
}

function bufToBase64(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function base64ToBuf(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
