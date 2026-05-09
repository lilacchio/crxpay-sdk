/**
 * Security smoke tests — exercise the boundaries that protect crxpay
 * customers and developers when the SDK source is public on GitHub.
 *
 * The threat model assumes an attacker can:
 *   - Read the SDK source (it's open source)
 *   - Inspect any extension's chrome.storage.local via DevTools
 *   - Install a sibling extension that wants to lift our customer's auth
 *   - Send arbitrary chrome.runtime messages to our background worker
 *   - Modify the published cache entry to escalate to "active"
 *
 * The SDK's job is to keep the publishable key from doing anything more
 * than the customer-facing surface allows. Server-side org binding does
 * the real authorization — this file just verifies the client-side
 * boundaries we did claim hold.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SignedCache } from '../storage/signed-cache.js';
import { secureSet, secureGet, secureRemove, _resetForTests } from '../storage/secure-storage.js';
import {
  validateIdentify,
  validatePriceId,
  validateCoupon,
  validateDeviceFingerprint,
  validatePlan,
} from '../lib/validators.js';
import type { Subscription } from '@crxpay/types';

const RUNTIME_ID = 'test-extension-id-abc123';
const PUB_KEY = 'crxpay_pub_test_smoke';

function fakeSub(over: Partial<Subscription> = {}): Subscription {
  return {
    status: 'active',
    isActive: true,
    isInGracePeriod: false,
    currentPeriodEnd: new Date(Date.now() + 86_400_000),
    renewsAt: new Date(Date.now() + 86_400_000),
    graceUntil: null,
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    discount: null,
    hasEntitlement: () => true,
    entitlements: [{ identifier: 'pro', expiresAt: null }],
    _cachedAt: new Date(),
    _source: 'network',
    ...over,
  };
}

beforeEach(() => {
  _resetForTests();
});

// ─── 1. Signed cache rejects DevTools tampering ──────────────────────────────
describe('signed cache tamper detection', () => {
  it('rejects a cache entry whose data field was edited in DevTools', async () => {
    const cache = new SignedCache(RUNTIME_ID, PUB_KEY);
    await cache.write(fakeSub({ status: 'none', isActive: false, entitlements: [], hasEntitlement: () => false }));

    // Attacker opens DevTools → Application → Storage → edits the JSON
    // to flip status from 'none' → 'active', keeping the original signature.
    const stored = await chrome.storage.local.get('crxpay_subscription_v1');
    const entry = stored['crxpay_subscription_v1'] as { data: string; sig: string; ts: number; ttl: number };
    const tampered = JSON.parse(entry.data) as Record<string, unknown>;
    tampered.status = 'active';
    tampered.isActive = true;
    tampered.entitlements = [{ identifier: 'pro', expiresAt: null }];
    await chrome.storage.local.set({
      crxpay_subscription_v1: { ...entry, data: JSON.stringify(tampered) },
    });

    const read = await cache.read();
    expect(read).toBeNull(); // signature no longer matches → cache discarded
  });

  it('rejects a cache entry whose ttl was extended', async () => {
    const cache = new SignedCache(RUNTIME_ID, PUB_KEY);
    await cache.write(fakeSub(), { ttlMs: 60_000 });

    const stored = await chrome.storage.local.get('crxpay_subscription_v1');
    const entry = stored['crxpay_subscription_v1'] as { data: string; sig: string; ts: number; ttl: number };
    // Attacker extends ttl from 60s → 100 years to keep stale "active" forever.
    await chrome.storage.local.set({
      crxpay_subscription_v1: { ...entry, ttl: 60_000 * 60 * 24 * 365 * 100 },
    });

    expect(await cache.read()).toBeNull();
  });

  it('rejects a cache written under a different extension id (cross-install replay)', async () => {
    // Extension A writes a paid sub to its cache.
    const cacheA = new SignedCache('extension-A', PUB_KEY);
    await cacheA.write(fakeSub());
    const stored = await chrome.storage.local.get('crxpay_subscription_v1');

    // Attacker copies the entire cache entry into Extension B's storage.
    await chrome.storage.local.set(stored);
    const cacheB = new SignedCache('extension-B', PUB_KEY);
    expect(await cacheB.read()).toBeNull();
  });
});

// ─── 2. Encrypted storage hides license keys + JWTs from sibling extensions ──
describe('encrypted secret storage', () => {
  it('does NOT persist plaintext license keys to chrome.storage.local', async () => {
    await secureSet('crxpay_license_key_v2', 'CXPAY-FAKE-LICENSE-KEY-12345');
    const raw = await chrome.storage.local.get('crxpay_license_key_v2');
    const stored = JSON.stringify(raw);
    expect(stored).not.toContain('CXPAY-FAKE-LICENSE-KEY-12345');
    // Stored shape must be the encrypted record envelope, not the raw string.
    const rec = (raw as Record<string, { v: number; iv: string; ct: string }>)['crxpay_license_key_v2'];
    expect(rec.v).toBe(1);
    expect(typeof rec.iv).toBe('string');
    expect(typeof rec.ct).toBe('string');
  });

  it('round-trips: same install can decrypt what it wrote', async () => {
    await secureSet('crxpay_license_key_v2', 'XX-ROUND-TRIP-YY');
    expect(await secureGet('crxpay_license_key_v2')).toBe('XX-ROUND-TRIP-YY');
  });

  it('migrates legacy plaintext entries on first read, then deletes the legacy key', async () => {
    await chrome.storage.local.set({ crxpay_license_key: 'LEGACY-PLAINTEXT-KEY' });
    const recovered = await secureGet('crxpay_license_key_v2', 'crxpay_license_key');
    expect(recovered).toBe('LEGACY-PLAINTEXT-KEY');

    // After migration: legacy key is gone, new key is encrypted.
    const after = await chrome.storage.local.get(['crxpay_license_key', 'crxpay_license_key_v2']);
    expect((after as Record<string, unknown>)['crxpay_license_key']).toBeUndefined();
    expect(JSON.stringify(after)).not.toContain('LEGACY-PLAINTEXT-KEY');
  });

  it('a sibling extension cannot decrypt our ciphertext', async () => {
    // We write under our extension id.
    await secureSet('crxpay_license_key_v2', 'SECRET-FROM-EXT-A');
    const ciphertext = await chrome.storage.local.get('crxpay_license_key_v2');

    // Sibling reads chrome.storage.local (which it can't actually do across
    // extensions in real Chrome, but model it by re-deriving the key with a
    // different runtime id and trying to decrypt the same blob).
    const realRuntimeId = chrome.runtime.id;
    Object.defineProperty(chrome.runtime, 'id', { value: 'sibling-extension-id', configurable: true });
    _resetForTests();
    try {
      await chrome.storage.local.set(ciphertext);
      const lifted = await secureGet('crxpay_license_key_v2');
      expect(lifted).toBeNull(); // wrong key → AES-GCM auth tag fails → null
    } finally {
      Object.defineProperty(chrome.runtime, 'id', { value: realRuntimeId, configurable: true });
      _resetForTests();
    }
  });

  it('secureRemove clears both the new and legacy keys', async () => {
    await chrome.storage.local.set({ crxpay_license_key: 'old' });
    await secureSet('crxpay_license_key_v2', 'new');
    await secureRemove('crxpay_license_key_v2', 'crxpay_license_key');
    const after = await chrome.storage.local.get(['crxpay_license_key', 'crxpay_license_key_v2']);
    expect(Object.keys(after as Record<string, unknown>)).toHaveLength(0);
  });
});

// ─── 3. Public-input validators reject hostile input pre-network ─────────────
describe('input validators', () => {
  it('rejects malformed identify() payloads', () => {
    expect(validateIdentify({ email: 'not-an-email' })).toMatch(/email/);
    expect(validateIdentify({ email: 'a'.repeat(300) })).toMatch(/email/);
    expect(validateIdentify({ externalUserId: '' })).toMatch(/externalUserId/);
    expect(validateIdentify({ externalUserId: 'x'.repeat(300) })).toMatch(/externalUserId/);
    expect(validateIdentify({ email: 'ok@example.com' })).toBeNull();
    expect(validateIdentify({ externalUserId: 'usr_123' })).toBeNull();
  });

  it('rejects priceId with control chars / XSS attempts', () => {
    expect(validatePriceId('<script>alert(1)</script>')).not.toBeNull();
    expect(validatePriceId('price_test\nwith\nnewlines')).not.toBeNull();
    expect(validatePriceId('price; DROP TABLE prices;--')).not.toBeNull();
    expect(validatePriceId('a'.repeat(300))).not.toBeNull();
    expect(validatePriceId('price_1TOkICCPSxkouMAeimgRVhc8')).toBeNull();
    expect(validatePriceId(undefined)).toBeNull(); // optional
  });

  it('rejects coupon with shell metacharacters', () => {
    expect(validateCoupon('VALID20')).toBeNull();
    expect(validateCoupon('"; rm -rf /')).not.toBeNull();
    expect(validateCoupon('A B')).not.toBeNull(); // spaces
    expect(validateCoupon('a'.repeat(80))).not.toBeNull(); // too long
  });

  it('rejects deviceFingerprint with malformed input', () => {
    expect(validateDeviceFingerprint('mac-laptop-2024')).toBeNull();
    expect(validateDeviceFingerprint('')).not.toBeNull();
    expect(validateDeviceFingerprint('a'.repeat(300))).not.toBeNull();
  });

  it('rejects plan with malformed input', () => {
    expect(validatePlan('pro-monthly')).toBeNull();
    expect(validatePlan('')).not.toBeNull();
    expect(validatePlan('a'.repeat(300))).not.toBeNull();
  });
});

// ─── 4. handleMessage rejects messages from foreign senders ──────────────────
describe('cross-extension message rejection', () => {
  it('drops a CRXPAY_GET_SUBSCRIPTION whose sender.id is a different extension', async () => {
    // Late import: CrxPayBackground.configure() touches chrome.alarms which
    // the global mock provides, but module-level side effects (ApiClient
    // construction with fetch) shouldn't run at file-top.
    const mod = await import('../contexts/background.js');
    const client = mod.CrxPay.configure({ apiKey: PUB_KEY });

    const reply = await client.handleMessage(
      { type: 'CRXPAY_GET_SUBSCRIPTION' },
      // Real Chrome populates sender.id with the originating extension's id.
      // A sibling extension declared in externally_connectable would surface
      // here with its own id — must be rejected.
      { id: 'sibling-extension-id' } as chrome.runtime.MessageSender,
    );
    expect(reply).toBeNull();
  });

  it('accepts a message from our own context (sender.id matches runtime.id)', async () => {
    // Seed a fresh signed cache entry so getSubscription returns instantly
    // from cache instead of attempting a network fetch (no fetch mock here).
    const cache = new SignedCache(chrome.runtime.id, `live:${PUB_KEY}`);
    await cache.write(fakeSub());

    const mod = await import('../contexts/background.js');
    const client = mod.CrxPay.configure({ apiKey: PUB_KEY });

    const reply = await client.handleMessage(
      { type: 'CRXPAY_GET_SUBSCRIPTION' },
      { id: chrome.runtime.id } as chrome.runtime.MessageSender,
    );
    // Sender accepted → got the cached Result envelope back, not null.
    expect(reply).toMatchObject({ ok: true });
  });

  it('accepts a message when sender.id is undefined (extension-internal contexts)', async () => {
    // Popup / options pages calling sendMessage often arrive with sender.id
    // unset by Chrome — the guard must allow these.
    const cache = new SignedCache(chrome.runtime.id, `live:${PUB_KEY}`);
    await cache.write(fakeSub());

    const mod = await import('../contexts/background.js');
    const client = mod.CrxPay.configure({ apiKey: PUB_KEY });

    const reply = await client.handleMessage(
      { type: 'CRXPAY_GET_SUBSCRIPTION' },
      {} as chrome.runtime.MessageSender,
    );
    expect(reply).toMatchObject({ ok: true });
  });
});

// ─── 5. Boot health check ───────────────────────────────────────────────────
describe('client.healthCheck()', () => {
  it('returns booting → ok over time, with extensionId and truncated api key', async () => {
    const mod = await import('../contexts/background.js');
    const client = mod.CrxPay.configure({ apiKey: 'crxpay_pub_smoke_health_test_xyz', baseUrl: 'http://127.0.0.1:1' });

    const initial = client.healthCheck();
    expect(initial.status).toBe('booting');
    expect(initial.bootStartedAt).toBeGreaterThan(0);
    expect(initial.bootCompletedAt).toBeNull();
    expect(initial.extensionId).toBe(chrome.runtime.id);
    expect(initial.apiKey).toMatch(/^crxpay_pub_smoke_/);
    expect(initial.apiKey.endsWith('…')).toBe(true);
    expect(initial.mode).toBe('live');

    // Give boot tasks a beat to settle. With the unreachable baseUrl above,
    // ensureInstallRegistered will fail — health should land on 'degraded'
    // (boot completed but with errors) rather than staying 'booting' forever.
    await new Promise((r) => setTimeout(r, 200));
    const settled = client.healthCheck();
    expect(['ok', 'degraded']).toContain(settled.status);
    expect(settled.bootCompletedAt).not.toBeNull();
  });
});

// ─── 6. Build-artifact hygiene ───────────────────────────────────────────────
describe('build artifacts', () => {
  it('source files import nothing that would leak the publishable key beyond URL params', async () => {
    // Sanity: secure-storage has no path that writes the API key (only
    // license keys + JWTs go through it). This guards against future
    // accidental wiring where a developer reuses the helper for the api key.
    const fs = await import('node:fs/promises');
    const src = await fs.readFile(
      new URL('../storage/secure-storage.ts', import.meta.url),
      'utf-8',
    );
    expect(src).not.toMatch(/apiKey|api_key|publishableKey/i);
  });
});
