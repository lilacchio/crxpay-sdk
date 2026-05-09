import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isUnpackedExtension, resolveMode } from '../lib/mode.js';

// Minimal chrome.runtime stub. vitest's happy-dom env does not provide it.
declare global {
  // eslint-disable-next-line no-var
  var chrome: {
    runtime?: { getManifest?: () => { update_url?: string } };
  };
}

describe('isUnpackedExtension', () => {
  beforeEach(() => {
    globalThis.chrome = { runtime: { getManifest: () => ({}) } };
  });

  afterEach(() => {
    // @ts-expect-error clean up
    delete globalThis.chrome;
  });

  it('returns true when manifest has no update_url (unpacked dev build)', () => {
    globalThis.chrome.runtime!.getManifest = () => ({});
    expect(isUnpackedExtension()).toBe(true);
  });

  it('returns false when manifest has update_url (store-installed)', () => {
    globalThis.chrome.runtime!.getManifest = () => ({
      update_url: 'https://clients2.google.com/service/update2/crx',
    });
    expect(isUnpackedExtension()).toBe(false);
  });

  it('returns false when chrome.runtime is unavailable (not in extension context)', () => {
    // @ts-expect-error intentional
    delete globalThis.chrome;
    expect(isUnpackedExtension()).toBe(false);
  });

  it('returns false when getManifest throws', () => {
    globalThis.chrome.runtime!.getManifest = () => {
      throw new Error('runtime invalidated');
    };
    expect(isUnpackedExtension()).toBe(false);
  });
});

describe('resolveMode', () => {
  beforeEach(() => {
    globalThis.chrome = { runtime: { getManifest: () => ({}) } };
  });

  afterEach(() => {
    // @ts-expect-error
    delete globalThis.chrome;
  });

  it('testMode=true forces test', () => {
    globalThis.chrome.runtime!.getManifest = () => ({
      update_url: 'https://clients2.google.com/service/update2/crx',
    });
    expect(resolveMode(true)).toBe('test');
  });

  it('testMode=false forces live even on unpacked extension', () => {
    globalThis.chrome.runtime!.getManifest = () => ({});
    expect(resolveMode(false)).toBe('live');
  });

  it('testMode=undefined auto-detects live on published extension', () => {
    globalThis.chrome.runtime!.getManifest = () => ({
      update_url: 'https://clients2.google.com/service/update2/crx',
    });
    expect(resolveMode(undefined)).toBe('live');
  });

  it('testMode=undefined auto-detects test on unpacked extension', () => {
    globalThis.chrome.runtime!.getManifest = () => ({});
    expect(resolveMode(undefined)).toBe('test');
  });

  it('testMode="auto" behaves like undefined', () => {
    globalThis.chrome.runtime!.getManifest = () => ({});
    expect(resolveMode('auto')).toBe('test');
    globalThis.chrome.runtime!.getManifest = () => ({
      update_url: 'https://clients2.google.com/service/update2/crx',
    });
    expect(resolveMode('auto')).toBe('live');
  });
});

describe('ApiClient mode header', () => {
  it('sends X-CrxPay-Mode: test when constructed with mode="test"', async () => {
    const { ApiClient } = await import('../api/client.js');
    const capturedHeaders: Record<string, string> = {};
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => {
      Object.assign(capturedHeaders, init.headers as Record<string, string>);
      return new Response(JSON.stringify({ status: 'none', isActive: false, isInGracePeriod: false, currentPeriodEnd: null, cancelAtPeriodEnd: false, trialEnd: null, pausedAt: null, entitlements: [] }), { status: 200 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const client = new ApiClient('crxpay_pub_test', 'https://api.test', 'test');
    await client.getSubscription();
    expect(capturedHeaders['X-CrxPay-Mode']).toBe('test');
    expect(client.getMode()).toBe('test');
  });

  it('sends X-CrxPay-Mode: live by default', async () => {
    const { ApiClient } = await import('../api/client.js');
    const capturedHeaders: Record<string, string> = {};
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => {
      Object.assign(capturedHeaders, init.headers as Record<string, string>);
      return new Response(JSON.stringify({ status: 'none', isActive: false, isInGracePeriod: false, currentPeriodEnd: null, cancelAtPeriodEnd: false, trialEnd: null, pausedAt: null, entitlements: [] }), { status: 200 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const client = new ApiClient('crxpay_pub_test', 'https://api.test');
    await client.getSubscription();
    expect(capturedHeaders['X-CrxPay-Mode']).toBe('live');
  });
});
