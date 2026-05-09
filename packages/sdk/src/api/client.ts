/**
 * Typed HTTP client for the crxpay.io API.
 *
 * - Every method returns Result<T> — never throws
 * - Zod validation on every response
 * - Exponential backoff retry on 5xx / network errors (1s, 2s, 4s)
 * - No retry on 4xx (client errors) — return immediately
 */
import { z } from 'zod';
import type { Result, CrxPayErrorCode, Mode } from '../types.js';
import {
  SubscriptionResponseSchema,
  OfferingsResponseSchema,
  IdentifyResponseSchema,
  RegisterInstallResponseSchema,
  CheckoutResponseSchema,
  PortalResponseSchema,
  MagicLinkResponseSchema,
  AuthVerifyResponseSchema,
  LicenseActivateResponseSchema,
  LicenseDeactivateResponseSchema,
  type SubscriptionApiResponse,
  type LicenseActivateResponse,
} from './schemas.js';
import type { Offerings } from '@crxpay/types';
import type { BrowserKind } from '../lib/client-info.js';

const DEFAULT_BASE_URL = 'https://api.crxpay.io';
const MAX_RETRIES = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── ApiClient ────────────────────────────────────────────────────────────────

export class ApiClient {
  private apiKey: string;
  private baseUrl: string;
  private authToken: string | null = null; // customer JWT (set after magic-link verify)
  private mode: Mode;
  private installId: string | null = null;
  private version: string | undefined;

  constructor(apiKey: string, baseUrl = DEFAULT_BASE_URL, mode: Mode = 'live') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.mode = mode;
  }

  setAuthToken(token: string | null) {
    this.authToken = token;
  }

  /**
   * Called once by the background context after getInstallId() resolves so
   * every subsequent request carries X-CrxPay-Install-Id. The server uses
   * this to bump last_seen_at and scope attribution for anonymous users.
   */
  setInstallContext(installId: string, version?: string) {
    this.installId = installId;
    this.version = version;
  }

  getMode(): Mode {
    return this.mode;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  // ─── SDK Routes ────────────────────────────────────────────────────────────

  async getSubscription(): Promise<Result<SubscriptionApiResponse>> {
    return this.get('/v1/sdk/subscription', SubscriptionResponseSchema);
  }

  async getOfferings(): Promise<Result<Offerings>> {
    return this.get('/v1/sdk/offerings', OfferingsResponseSchema);
  }

  /**
   * Phase EX-X1: list running experiments + this install's sticky variant
   * assignment. The server creates the assignment on first call (deterministic
   * hash of install_id) so subsequent calls are cheap reads.
   */
  async getExperiments(): Promise<Result<{ experiments: Array<{
    id: string;
    key: string;
    assignedVariantKey: string;
    assignedVariantId: string;
    payload?: unknown;
  }> }>> {
    const schema = z.object({
      experiments: z.array(z.object({
        id: z.string(),
        key: z.string(),
        assignedVariantKey: z.string(),
        assignedVariantId: z.string(),
        // Server always includes this; zod treats z.unknown() as optional which
        // is fine because callers do `payload ?? {}` regardless.
        payload: z.unknown(),
      })),
    });
    return this.get('/v1/sdk/experiments', schema);
  }

  /**
   * Fire-and-mostly-forget exposure ping. The server dedups per
   * (experiment, install) so retrying is safe.
   */
  async exposeExperiment(experimentId: string, variantId: string): Promise<Result<{ ok: boolean }>> {
    const schema = z.object({ ok: z.boolean() });
    return this.post('/v1/sdk/experiments/expose', schema, { experimentId, variantId });
  }

  async identify(
    opts: { email?: string; externalUserId?: string },
    installId: string | null
  ): Promise<Result<{ customerId: string; installId: string | null; firstSeenAt: Date }>> {
    const result = await this.post('/v1/sdk/identify', IdentifyResponseSchema, {
      email: opts.email,
      externalUserId: opts.externalUserId,
      installId,
    });
    if (!result.ok) return result;
    return {
      ok: true,
      data: {
        customerId: result.data.customerId,
        installId: result.data.installId,
        firstSeenAt: new Date(result.data.firstSeenAt),
      },
    };
  }

  /**
   * Register an anonymous install. Called once on SDK boot so the funnel
   * ("installs → paid") has a row to attribute to before the user identifies.
   */
  async registerInstall(data: {
    installId: string;
    extensionVersion?: string;
    locale?: string;
    browser?: BrowserKind;
  }): Promise<Result<{ customerId: string; isNew: boolean }>> {
    return this.post('/v1/sdk/register-install', RegisterInstallResponseSchema, data);
  }

  async setAttributes(attributes: Record<string, string>): Promise<Result<void>> {
    const result = await this.post('/v1/sdk/attributes', z.object({ ok: z.boolean() }), { attributes });
    if (!result.ok) return result;
    return { ok: true, data: undefined };
  }

  async getInfo(): Promise<Result<{ extensionId: string }>> {
    return this.get('/v1/sdk/info', z.object({ extensionId: z.string() }));
  }

  async createCheckout(
    priceId?: string,
    opts: { offeringIdentifier?: string; coupon?: string } = {}
  ): Promise<Result<{ url: string }>> {
    return this.post('/v1/sdk/checkout', CheckoutResponseSchema, {
      priceId,
      offeringIdentifier: opts.offeringIdentifier,
      coupon: opts.coupon,
    });
  }

  async validateCoupon(code: string): Promise<Result<{ code: string; type: string; amount: number; durationMonths: number | null; expiresAt: number | null }>> {
    const schema = z.object({
      code: z.string(),
      type: z.string(),
      amount: z.number(),
      durationMonths: z.number().nullable(),
      expiresAt: z.number().nullable(),
    });
    return this.post('/v1/sdk/coupons/validate', schema, { code });
  }

  async createPortal(): Promise<Result<{ url: string }>> {
    return this.post('/v1/sdk/portal', PortalResponseSchema, {});
  }

  async previewPlanChange(newPriceId: string): Promise<Result<{
    amountDue: number;
    amountRemaining: number;
    currency: string;
    prorationDate: number;
    lines: Array<{ description: string | null; amount: number; currency: string; proration: boolean; periodStart: number | null; periodEnd: number | null }>;
  }>> {
    const schema = z.object({
      amountDue: z.number(),
      amountRemaining: z.number(),
      currency: z.string(),
      prorationDate: z.number(),
      lines: z.array(z.object({
        description: z.string().nullable(),
        amount: z.number(),
        currency: z.string(),
        proration: z.boolean(),
        periodStart: z.number().nullable(),
        periodEnd: z.number().nullable(),
      })),
    });
    return this.post('/v1/sdk/subscription/change/preview', schema, { newPriceId });
  }

  async changePlan(newPriceId: string): Promise<Result<{ ok: boolean; processorSubscriptionId: string; status: string }>> {
    const schema = z.object({
      ok: z.boolean(),
      processorSubscriptionId: z.string(),
      status: z.string(),
    });
    return this.post('/v1/sdk/subscription/change', schema, { newPriceId });
  }

  async sendMagicLink(email: string, extensionId: string): Promise<Result<void>> {
    const result = await this.post('/v1/sdk/auth/magic-link', MagicLinkResponseSchema, { email, extensionId });
    if (!result.ok) return result;
    return { ok: true, data: undefined };
  }

  async activateLicense(
    key: string,
    installId: string,
    deviceFingerprint?: string,
  ): Promise<Result<LicenseActivateResponse>> {
    return this.post('/v1/sdk/licenses/activate', LicenseActivateResponseSchema, {
      key,
      installId,
      deviceFingerprint,
    });
  }

  async deactivateLicense(key: string, installId: string): Promise<Result<{ deactivated: true }>> {
    return this.post('/v1/sdk/licenses/deactivate', LicenseDeactivateResponseSchema, {
      key,
      installId,
    });
  }

  async verifyMagicLink(token: string): Promise<Result<{ jwtToken: string; customerId: string }>> {
    const result = await this.post('/v1/sdk/auth/verify', AuthVerifyResponseSchema, { token });
    if (!result.ok) return result;
    return { ok: true, data: { jwtToken: result.data.token, customerId: result.data.customerId } };
  }

  // ─── HTTP primitives ───────────────────────────────────────────────────────

  private async get<T>(path: string, schema: z.ZodType<T>): Promise<Result<T>> {
    return this.request('GET', path, schema);
  }

  private async post<T>(path: string, schema: z.ZodType<T>, body: unknown): Promise<Result<T>> {
    return this.request('POST', path, schema, body);
  }

  private async request<T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
    attempt = 0
  ): Promise<Result<T>> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      'X-CrxPay-Mode': this.mode,
    };
    if (this.authToken) {
      headers['X-Customer-Token'] = this.authToken;
    }
    // Install identity + version — used by last-seen middleware and analytics.
    if (this.installId) headers['X-CrxPay-Install-Id'] = this.installId;
    if (this.version) headers['X-CrxPay-Version'] = this.version;
    // A9b/A9h: Send user's locale for multi-currency / geo-pricing
    try {
      const locale = typeof navigator !== 'undefined' ? navigator.language : undefined;
      if (locale) headers['X-CrxPay-Locale'] = locale;
    } catch {
      // navigator not available in service worker — skip
    }

    try {
      const res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      // ── 4xx — client errors, never retry ──────────────────────────────────
      if (res.status === 401) {
        return err('INVALID_API_KEY', 'Invalid API key');
      }
      if (res.status === 429) {
        return err('RATE_LIMITED', 'Rate limited — slow down requests');
      }
      if (res.status >= 400 && res.status < 500) {
        return err('NETWORK_UNAVAILABLE', `Client error: HTTP ${res.status}`);
      }

      // ── 5xx — server errors, retry with backoff ────────────────────────────
      if (res.status >= 500) {
        if (attempt < MAX_RETRIES) {
          await sleep(Math.pow(2, attempt) * 1000);
          return this.request(method, path, schema, body, attempt + 1);
        }
        return err('PAYMENT_PROCESSOR_ERROR', `Server error: HTTP ${res.status}`);
      }

      // ── 2xx — parse and validate ───────────────────────────────────────────
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        return err('NETWORK_UNAVAILABLE', 'Invalid JSON response from API');
      }

      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        return err('NETWORK_UNAVAILABLE', `Unexpected API response shape: ${parsed.error.message}`);
      }
      return { ok: true, data: parsed.data };
    } catch (e) {
      // Network-level error (fetch threw)
      if (attempt < MAX_RETRIES) {
        await sleep(Math.pow(2, attempt) * 1000);
        return this.request(method, path, schema, body, attempt + 1);
      }
      return err('NETWORK_UNAVAILABLE', e instanceof Error ? e.message : 'Network unavailable');
    }
  }
}

function err(code: CrxPayErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}
