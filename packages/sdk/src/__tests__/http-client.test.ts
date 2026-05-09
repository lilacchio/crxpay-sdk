import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiClient } from '../api/client.js';

const API_KEY = 'crxpay_pub_testkey123';
const BASE_URL = 'http://localhost:8787';

function makeClient() {
  return new ApiClient(API_KEY, BASE_URL);
}

function mockFetch(status: number, body: unknown) {
  return vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      status,
      ok: status >= 200 && status < 300,
      json: () => Promise.resolve(body),
    })
  );
}

function mockFetchError(message = 'Network error') {
  return vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(message)));
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.useFakeTimers();
});

describe('ApiClient', () => {
  describe('getSubscription()', () => {
    it('parses a valid subscription response', async () => {
      mockFetch(200, {
        customerId: 'cust_123',
        status: 'active',
        isActive: true,
        isInGracePeriod: false,
        currentPeriodEnd: '2025-12-31T00:00:00.000Z',
        renewsAt: '2025-12-31T00:00:00.000Z',
        graceUntil: null,
        cancelAtPeriodEnd: false,
        trialEnd: null,
        pausedAt: null,
        entitlements: [{ identifier: 'pro', expiresAt: null }],
      });

      const client = makeClient();
      const result = await client.getSubscription();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.status).toBe('active');
        expect(result.data.entitlements[0].identifier).toBe('pro');
      }
    });

    it('returns NETWORK_UNAVAILABLE for invalid response shape', async () => {
      mockFetch(200, { this_is: 'wrong' });
      const result = await makeClient().getSubscription();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('NETWORK_UNAVAILABLE');
    });
  });

  describe('getOfferings()', () => {
    it('parses a valid offerings response', async () => {
      mockFetch(200, {
        current: {
          identifier: 'default',
          packages: [
            {
              id: 'pkg_1',
              type: 'monthly',
              identifier: '$rc_monthly',
              productId: 'prod_1',
              productName: 'Pro Monthly',
              price: {
                id: 'price_1',
                processorPriceId: 'price_stripe_1',
                currency: 'USD',
                amountCents: 999,
                interval: 'month',
                trialDays: 7,
              },
            },
          ],
        },
        all: {},
      });

      const result = await makeClient().getOfferings();
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.current?.identifier).toBe('default');
        expect(result.data.current?.packages[0].type).toBe('monthly');
        expect(result.data.current?.packages[0].price.amountCents).toBe(999);
      }
    });

    it('handles null current offering', async () => {
      mockFetch(200, { current: null, all: {} });
      const result = await makeClient().getOfferings();
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.current).toBeNull();
    });
  });

  describe('error handling — no retry', () => {
    it('401 → INVALID_API_KEY (no retry)', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 401, ok: false, json: () => Promise.resolve({ error: 'invalid_api_key' }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const result = await makeClient().getSubscription();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('INVALID_API_KEY');
      // Must not retry on 401
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('429 → RATE_LIMITED (no retry)', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 429, ok: false, json: () => Promise.resolve({}),
      });
      vi.stubGlobal('fetch', fetchMock);

      const result = await makeClient().getSubscription();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('RATE_LIMITED');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('400 → NETWORK_UNAVAILABLE (no retry)', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 400, ok: false, json: () => Promise.resolve({}),
      });
      vi.stubGlobal('fetch', fetchMock);

      const result = await makeClient().getSubscription();
      expect(result.ok).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('error handling — with retry (fake timers)', () => {
    it('503 → retries 3 times then fails', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 503, ok: false, json: () => Promise.resolve({}),
      });
      vi.stubGlobal('fetch', fetchMock);

      const resultPromise = makeClient().getSubscription();
      // Advance timers for each retry: 1s, 2s, 4s
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.ok).toBe(false);
      // initial attempt + 3 retries = 4 calls
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('recovers on second attempt', async () => {
      const goodResponse = {
        customerId: 'c1',
        status: 'active',
        isActive: true,
        isInGracePeriod: false,
        currentPeriodEnd: null,
        renewsAt: null,
        graceUntil: null,
        cancelAtPeriodEnd: false,
        trialEnd: null,
        pausedAt: null,
        entitlements: [],
      };
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({ status: 503, ok: false, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({ status: 200, ok: true, json: () => Promise.resolve(goodResponse) });
      vi.stubGlobal('fetch', fetchMock);

      const resultPromise = makeClient().getSubscription();
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('network error → retries then NETWORK_UNAVAILABLE', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new Error('Failed to fetch'));
      vi.stubGlobal('fetch', fetchMock);

      const resultPromise = makeClient().getSubscription();
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('NETWORK_UNAVAILABLE');
      expect(fetchMock).toHaveBeenCalledTimes(4); // 1 + 3 retries
    });
  });

  describe('auth headers', () => {
    it('includes Authorization header with API key', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: () => Promise.resolve({
          customerId: 'c1',
          status: 'none',
          isActive: false,
          isInGracePeriod: false,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          trialEnd: null,
          pausedAt: null,
          entitlements: [],
        }),
      });
      vi.stubGlobal('fetch', fetchMock);

      await makeClient().getSubscription();
      const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
      const headers = options.headers as Record<string, string>;
      expect(headers['Authorization']).toBe(`Bearer ${API_KEY}`);
    });

    it('includes X-Customer-Token when set', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: () =>
          Promise.resolve({ current: null, all: {} }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const client = makeClient();
      client.setAuthToken('jwt_customer_token');
      await client.getOfferings();

      const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
      const headers = options.headers as Record<string, string>;
      expect(headers['X-Customer-Token']).toBe('jwt_customer_token');
    });
  });
});
