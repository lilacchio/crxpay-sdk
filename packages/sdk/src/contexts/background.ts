/**
 * @crxpay/sdk/background
 * Service worker context — the only context that owns network calls.
 *
 * Responsibilities:
 *   1. Maintain the HMAC-signed subscription cache (chrome.storage.local)
 *   2. Manage the XState subscription FSM
 *   3. Schedule cache refresh via chrome.alarms (MV3 safe)
 *   4. Handle all CRXPAY_* messages from content scripts and popups
 *   5. Track anonymous installId before email identification
 */
import type { Offerings } from '@crxpay/types';
import type { CrxPayConfig, Result } from '../types.js';
import { ApiClient } from '../api/client.js';
import { SignedCache, LICENSE_MAX_AGE_MS } from '../storage/signed-cache.js';
import { verifyKeySignature } from '../lib/license-verify.js';
import { getInstallId, clearInstallId } from '../lib/install-id.js';
import { getBrowser, getExtensionVersion, getLocale } from '../lib/client-info.js';
import { resolveMode } from '../lib/mode.js';
import { loadSession, clearSession } from '../auth/magic-link.js';
import { secureGet, secureSet, secureRemove } from '../storage/secure-storage.js';
import { createSubscriptionActor, statusToEvent } from '../state-machine/subscription.js';
import { dispatchMessage } from '../messaging/router.js';
import {
  validateIdentify,
  validatePriceId,
  validateCoupon,
  validateDeviceFingerprint,
  validatePlan,
} from '../lib/validators.js';
import type { CrxPayMessage, CrxPayEvent } from '../messaging/protocol.js';
import type { SubscriptionStatus, Subscription } from '@crxpay/types';

type PaidListener = (subscription: Subscription) => void;

/** Phase EX-X1: cached per-experiment assignment for this install. */
interface ExperimentAssignmentRecord {
  experimentId: string;
  variantId: string;
  variantKey: string;
  payload: unknown;
}

/** Internal: did we transition from not-paid to paid? */
function isPaidTransition(prev: SubscriptionStatus, next: SubscriptionStatus): boolean {
  const paidStates: SubscriptionStatus[] = ['active', 'trialing'];
  return paidStates.includes(next) && !paidStates.includes(prev);
}

const ALARM_NAME = 'crxpay-refresh';
const LICENSE_KEY_LEGACY = 'crxpay_license_key';
const LICENSE_KEY_STORAGE = 'crxpay_license_key_v2';

export class CrxPayBackground {
  private config: CrxPayConfig;
  private client: ApiClient;
  private cache: SignedCache;
  private actor: ReturnType<typeof createSubscriptionActor>;
  private currentStatus: SubscriptionStatus = 'none';
  // MV3 tears the service worker down when idle, so `currentStatus` resets to
  // 'none' on every cold start. Without seeding it from the cache, the first
  // fetch for an already-paid user computes a bogus none→active transition and
  // re-fires onPaid (duplicate "Payment received!" notifications). We seed once,
  // lazily, before the first transition is computed.
  private statusSeeded = false;
  // Guards pollForPayment so repeated openCheckout/changePlan calls don't stack
  // independent 2-minute poll loops that hammer the API and race each other.
  private pollActive = false;
  private paidListeners = new Set<PaidListener>();
  private extensionId: string | null = null;

  /**
   * Event emitter for payment transitions. Fires when a subscription moves
   * from a non-paid state (`none` / `expired` / `past_due` / `cancelled` / ...)
   * to `active` or `trialing`.
   *
   * Matches ExtPay's `extpay.onPaid` API. Listeners registered in the background
   * context are called in-process; the transition is also broadcast via
   * chrome.runtime.sendMessage so popup/options/content scripts can subscribe
   * without sharing module state.
   */
  onPaid = {
    addListener: (fn: PaidListener): (() => void) => {
      this.paidListeners.add(fn);
      return () => this.paidListeners.delete(fn);
    },
    removeListener: (fn: PaidListener): void => {
      this.paidListeners.delete(fn);
    },
  };

  // ─── Boot health (defends against silent-fail regressions) ────────────────
  // Track init success/failure so devs can `client.healthCheck()` to discover
  // problems that today only surface as "the SDK silently does nothing." The
  // ext-test-2 xstate-bundling bug we hit during EX-X1 is the canonical
  // example — module-level import failed and configure() never ran. We can't
  // catch that one here (the constructor was never called), but we CAN catch
  // every other init-time error.
  private bootStartedAt = 0;
  private bootCompletedAt: number | null = null;
  private bootErrors: Array<{ stage: string; message: string; at: number }> = [];

  private constructor(config: CrxPayConfig) {
    this.bootStartedAt = Date.now();
    this.config = config;
    const mode = resolveMode(config.testMode);
    this.client = new ApiClient(config.apiKey, config.baseUrl, mode);
    // Namespace the cache on mode so test and live data can coexist on one install
    // without poisoning each other after a mode toggle.
    this.cache = new SignedCache(chrome.runtime.id, `${mode}:${config.apiKey}`);
    this.actor = createSubscriptionActor();
    this.actor.start();
    if (config.debug) {
      console.warn(`[crxpay] mode=${mode} (config.testMode=${String(config.testMode)})`);
    }
  }

  static configure(config: CrxPayConfig): CrxPayBackground {
    const instance = new CrxPayBackground(config);
    instance.init();
    return instance;
  }

  // ─── Initialisation ────────────────────────────────────────────────────────

  private init(): void {
    const trace = (stage: string) => (err: unknown) => {
      this.bootErrors.push({
        stage,
        message: err instanceof Error ? err.message : String(err),
        at: Date.now(),
      });
      // Don't propagate — boot tasks must remain non-fatal — but make the
      // failure observable via healthCheck() and console (debug builds only).
      if (this.config.debug) {
        console.warn(`[crxpay] init.${stage} failed:`, err);
      }
    };

    // Restore persisted auth session
    loadSession(this.client).catch(trace('loadSession'));

    // Register this install server-side (idempotent) so anonymous analytics
    // has a row to attribute events to. Runs in the background — must not
    // block the rest of init or throw.
    this.ensureInstallRegistered()
      .then(() => { this.bootCompletedAt = Date.now(); })
      .catch(trace('ensureInstallRegistered'));

    // Offline integrity check on any persisted license key. If bytes have
    // been tampered with (or the stored key is from a dev build / unrelated
    // extension), evict it and blow away the cache so we don't serve stale
    // license-granted entitlements. Cheap (pure compute, no network).
    this.verifyStoredLicenseKey().catch(trace('verifyStoredLicenseKey'));

    // Schedule periodic background refresh via chrome.alarms (MV3-safe)
    const periodInMinutes =
      this.config.refreshInterval === 'hourly' ? 60
      : this.config.refreshInterval === 'daily' ? 1440
      : typeof this.config.refreshInterval === 'number' ? this.config.refreshInterval
      : 60;

    chrome.alarms.create(ALARM_NAME, { periodInMinutes });
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === ALARM_NAME) {
        this.fetchAndCache().catch(() => {});
      }
    });
  }

  /**
   * One-time-per-install bootstrap:
   *   1. Resolve the anonymous installId
   *   2. Teach the ApiClient to send X-CrxPay-Install-Id on every request
   *   3. Wire chrome.runtime.setUninstallURL so we capture uninstalls
   *   4. POST /v1/sdk/register-install (guarded by a local flag — idempotent
   *      at both layers, but we skip the network hop on subsequent boots)
   */
  private async ensureInstallRegistered(): Promise<void> {
    const installId = await getInstallId();
    const version = getExtensionVersion();
    const locale = getLocale();
    const browser = getBrowser();

    // Start tagging every outgoing request with install + version.
    this.client.setInstallContext(installId, version);

    // Configure the uninstall ping URL. Safe to call on every boot — Chrome
    // replaces the previous URL. Encoded API key lets the public endpoint
    // authenticate without a bearer header (the uninstall tab has none).
    try {
      const mode = resolveMode(this.config.testMode);
      const baseUrl = this.client.getBaseUrl();
      const url =
        `${baseUrl}/v1/uninstall` +
        `?k=${encodeURIComponent(this.config.apiKey)}` +
        `&i=${encodeURIComponent(installId)}` +
        `&m=${mode}`;
      chrome.runtime.setUninstallURL(url);
    } catch {
      // Non-MV3 environments won't have setUninstallURL — skip silently.
    }

    // Skip the network hop if we've already registered on this install.
    const REG_KEY = 'crxpay_install_registered';
    try {
      const stored = await chrome.storage.local.get(REG_KEY);
      const cachedVersion = stored[REG_KEY];
      if (cachedVersion === version) return;

      const result = await this.client.registerInstall({
        installId,
        extensionVersion: version,
        locale,
        browser,
      });
      if (result.ok) {
        // Cache the registered version so upgrades re-register (new version metadata).
        await chrome.storage.local.set({ [REG_KEY]: version ?? '1' });
      }
    } catch {
      // Registration failures are non-fatal — the middleware still bumps
      // last_seen_at on the next subscription fetch.
    }
  }

  // ─── Public message handler ────────────────────────────────────────────────

  /**
   * Wire this into chrome.runtime.onMessage.addListener.
   *
   * @example
   * const client = CrxPay.configure({ apiKey: 'crxpay_pub_...' });
   * chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
   *   if (msg.type?.startsWith('CRXPAY_')) {
   *     client.handleMessage(msg, sender).then(sendResponse);
   *     return true; // keep channel open for async
   *   }
   * });
   */
  async handleMessage(
    message: unknown,
    sender: chrome.runtime.MessageSender
  ): Promise<unknown> {
    // Defense in depth: chrome.runtime.onMessage only receives messages from
    // the same extension's own contexts (popup/options/content) plus any
    // explicitly externally_connectable origins. For same-extension senders
    // sender.id equals chrome.runtime.id; for unknown senders we drop. This
    // guards against (a) accidental wiring of externally_connectable, and
    // (b) cross-context confusion in tests/mocks.
    if (sender && sender.id && sender.id !== chrome.runtime.id) {
      return null;
    }
    const result = dispatchMessage(message, {
      CRXPAY_GET_SUBSCRIPTION:  () => this.getSubscription(),
      CRXPAY_SYNC_SUBSCRIPTION: () => this.syncSubscription(),
      CRXPAY_GET_OFFERINGS:     () => this.getOfferings(),
      CRXPAY_IDENTIFY:          (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_IDENTIFY' }>;
        return this.identify({ email: m.email, externalUserId: m.externalUserId });
      },
      CRXPAY_SET_ATTRIBUTES:    (msg) => this.setAttributes((msg as Extract<CrxPayMessage, { type: 'CRXPAY_SET_ATTRIBUTES' }>).attributes),
      CRXPAY_OPEN_CHECKOUT:     (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_OPEN_CHECKOUT' }>;
        return this.openCheckout(m.priceId, { coupon: m.coupon });
      },
      CRXPAY_PURCHASE:          (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_PURCHASE' }>;
        return this.purchase(m.priceId);
      },
      CRXPAY_OPEN_PORTAL:       () => this.openBillingPortal(),
      CRXPAY_OPEN_TRIAL:        () => this.openTrialPage(),
      CRXPAY_OPEN_LOGIN:        () => this.openLoginPage(),
      CRXPAY_SHOW_PAYWALL:      (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_SHOW_PAYWALL' }>;
        return this.showPaywall({ plan: m.plan, coupon: m.coupon });
      },
      CRXPAY_LOGOUT:            () => this.logout(),
      CRXPAY_PREVIEW_PLAN_CHANGE: (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_PREVIEW_PLAN_CHANGE' }>;
        return this.previewPlanChange(m.newPriceId);
      },
      CRXPAY_CHANGE_PLAN: (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_CHANGE_PLAN' }>;
        return this.changePlan(m.newPriceId);
      },
      CRXPAY_SHOW_UPSELL: (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_SHOW_UPSELL' }>;
        return this.showUpsell(m.afterSku);
      },
      CRXPAY_ACTIVATE_KEY: (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_ACTIVATE_KEY' }>;
        return this.activateKey(m.key, m.deviceFingerprint);
      },
      CRXPAY_DEACTIVATE_KEY: (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_DEACTIVATE_KEY' }>;
        return this.deactivateKey(m.key);
      },
      CRXPAY_GET_VARIANT: (msg) => {
        const m = msg as Extract<CrxPayMessage, { type: 'CRXPAY_GET_VARIANT' }>;
        return this.getVariant(m.experimentKey);
      },
    });

    return result === false ? null : result;
  }

  // ─── Subscription ──────────────────────────────────────────────────────────

  async getSubscription(): Promise<Result<Subscription>> {
    const cached = await this.cache.read();

    if (cached && !cached.isStale) {
      return { ok: true, data: cached.subscription };
    }

    // Stale or missing — fetch from network
    const networkResult = await this.fetchAndCache();
    if (networkResult.ok) return networkResult;

    // Network failed — serve stale cache rather than returning an error
    if (cached) {
      this.log('Network unavailable, serving stale cache');
      return { ok: true, data: { ...cached.subscription, _source: 'cache' } };
    }

    // No cache, no network — return unknown state
    return {
      ok: true,
      data: buildUnknownSubscription(),
    };
  }

  async syncSubscription(): Promise<Result<Subscription>> {
    await this.cache.invalidate();
    return this.fetchAndCache();
  }

  // ─── Offerings ─────────────────────────────────────────────────────────────

  async getOfferings(): Promise<Result<Offerings>> {
    return this.client.getOfferings();
  }

  // ─── Health check ──────────────────────────────────────────────────────────
  /**
   * Synchronous boot status. Use this in dev to verify the SDK is wired up
   * correctly — e.g. in your popup's open handler call
   * `client.healthCheck()` and surface `errors[]` to a debug panel.
   *
   * The biggest class of silent failures we've seen happens BEFORE
   * `configure()` even runs (e.g. a bare `import 'xstate'` MV3 can't resolve)
   * — those can't be caught here because the SDK module never loaded. For
   * those, see the bundling section in the SDK README.
   *
   * Returns:
   *   - `status: 'ok'` if init finished cleanly
   *   - `status: 'booting'` if init is still in flight (call again later)
   *   - `status: 'degraded'` if init completed but produced one or more
   *     non-fatal errors (e.g. install registration network failed) — the SDK
   *     still works, but something is wrong worth investigating
   */
  healthCheck(): {
    status: 'ok' | 'booting' | 'degraded';
    bootStartedAt: number;
    bootCompletedAt: number | null;
    errors: Array<{ stage: string; message: string; at: number }>;
    extensionId: string;
    apiKey: string; // truncated
    mode: 'test' | 'live';
  } {
    const status: 'ok' | 'booting' | 'degraded' =
      this.bootCompletedAt == null
        ? 'booting'
        : this.bootErrors.length > 0
          ? 'degraded'
          : 'ok';
    return {
      status,
      bootStartedAt: this.bootStartedAt,
      bootCompletedAt: this.bootCompletedAt,
      errors: [...this.bootErrors],
      extensionId: chrome.runtime.id,
      apiKey: this.config.apiKey.slice(0, 18) + '…',
      mode: resolveMode(this.config.testMode),
    };
  }

  // ─── Experiments (Phase EX-X1) ─────────────────────────────────────────────
  // The variant payload is fetched + cached for the SDK's session lifetime.
  // First call fires the network round-trip; subsequent getVariant() calls
  // hit the in-memory map. A single exposure event is fired per
  // (experiment_id) per session — server also dedups, so retries are safe.
  private experimentsPromise: Promise<Map<string, ExperimentAssignmentRecord>> | null = null;
  private exposed = new Set<string>();

  /**
   * Return the assigned variant for an experiment key. Returns
   * `{ variant: 'control', payload: {} }` on any miss (unknown key, network
   * down, no running experiment) so callers can branch unconditionally.
   *
   * Public method per the SDK convention — never throws, returns Result-shape.
   */
  async getVariant(experimentKey: string): Promise<Result<{ variant: string; payload: unknown }>> {
    const map = await this.loadExperiments();
    const hit = map.get(experimentKey);
    if (!hit) {
      // Unknown key (no such experiment running) — return a stable default so
      // calling code can always do `if (variant === 'B') ...` without
      // null-checking.
      return { ok: true, data: { variant: 'control', payload: {} } };
    }

    // Fire-and-forget exposure — debounce per experiment per session.
    if (!this.exposed.has(hit.experimentId)) {
      this.exposed.add(hit.experimentId);
      this.client.exposeExperiment(hit.experimentId, hit.variantId).catch(() => {
        // Drop the dedup so a transient failure can be retried on next getVariant.
        this.exposed.delete(hit.experimentId);
      });
    }
    return { ok: true, data: { variant: hit.variantKey, payload: hit.payload } };
  }

  /**
   * Internal: lazily fetch the experiments list once per SDK session. Stored
   * on `this` (not the signed cache) because experiments only matter while
   * the worker is alive — on next boot we re-fetch and any changes (new
   * experiment, paused experiment) take effect immediately.
   *
   * IMPORTANT: must wait for install_id to land on the ApiClient before
   * firing. The server returns an empty `experiments[]` when the request
   * has no `X-CrxPay-Install-Id` header, since assignment is sticky-per-
   * install. ensureInstallRegistered() runs in init() but it's fire-and-
   * forget, so without this gate getVariant() called within the first few
   * ms of SDK boot would race the install registration and silently return
   * the default control. The race is real — caught by EX-X1 acceptance.
   */
  private loadExperiments(): Promise<Map<string, ExperimentAssignmentRecord>> {
    if (this.experimentsPromise) return this.experimentsPromise;
    this.experimentsPromise = (async () => {
      const map = new Map<string, ExperimentAssignmentRecord>();
      // Resolve install_id directly and pin it on the client so the request
      // header is set even if ensureInstallRegistered() hasn't completed.
      const installId = await getInstallId();
      this.client.setInstallContext(installId, getExtensionVersion());
      const result = await this.client.getExperiments();
      if (!result.ok) {
        // Reset so the next call retries, but don't crash the caller.
        this.experimentsPromise = null;
        return map;
      }
      for (const exp of result.data.experiments) {
        map.set(exp.key, {
          experimentId: exp.id,
          variantId: exp.assignedVariantId,
          variantKey: exp.assignedVariantKey,
          payload: exp.payload,
        });
      }
      return map;
    })();
    return this.experimentsPromise;
  }

  // ─── Identity ──────────────────────────────────────────────────────────────

  /**
   * Identify the current anonymous install. Either `email`, `externalUserId`,
   * or both must be provided. The server aliases this data onto the existing
   * anonymous customer row — no new row is created, so analytics stays
   * stitched across the identify boundary.
   */
  async identify(opts: { email?: string; externalUserId?: string } | string): Promise<Result<void>> {
    // Back-compat: identify('user@x.com') still works as a shorthand.
    const normalized = typeof opts === 'string' ? { email: opts } : opts;
    if (!normalized.email && !normalized.externalUserId) {
      return {
        ok: false,
        error: { code: 'NETWORK_UNAVAILABLE', message: 'identify() requires email or externalUserId' },
      };
    }
    const idErr = validateIdentify(normalized);
    if (idErr) {
      return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: idErr } };
    }
    const installId = await getInstallId();
    const result = await this.client.identify(normalized, installId);
    if (!result.ok) return result;
    // Refresh subscription after identification (customer may now have active sub)
    this.fetchAndCache().catch(() => {});
    return { ok: true, data: undefined };
  }

  async setAttributes(attributes: Record<string, string>): Promise<Result<void>> {
    return this.client.setAttributes(attributes);
  }

  async logout(): Promise<Result<void>> {
    await clearSession(this.client);
    await clearInstallId();
    await this.cache.invalidate();
    this.currentStatus = 'none';
    return { ok: true, data: undefined };
  }

  // ─── License keys ──────────────────────────────────────────────────────────

  /**
   * Activate a license key on this install. Pre-validates the key offline
   * (Crockford + sha256 checksum) so mistypes never hit the network. On success
   * forces a subscription sync so license-backed entitlements land in the cache.
   */
  async activateKey(
    key: string,
    deviceFingerprint?: string,
  ): Promise<Result<{ seat: { used: number; of: number }; expiresAt: string | null }>> {
    const trimmed = key.trim().toUpperCase();
    if (!(await verifyKeySignature(trimmed))) {
      return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: 'Invalid license key format' } };
    }
    const fpErr = validateDeviceFingerprint(deviceFingerprint);
    if (fpErr) return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: fpErr } };
    const installId = await getInstallId();
    const result = await this.client.activateLicense(trimmed, installId, deviceFingerprint);
    if (!result.ok) return result;
    // Encrypt the persisted key (best-effort) so a sibling extension reading
    // the user's profile can't lift it for replay.
    await secureSet(LICENSE_KEY_STORAGE, trimmed);
    // Refresh subscription so license-granted entitlements become visible.
    this.fetchAndCache().catch(() => {});
    return { ok: true, data: { seat: result.data.seat, expiresAt: result.data.expiresAt } };
  }

  async deactivateKey(key: string): Promise<Result<void>> {
    const installId = await getInstallId();
    const trimmed = key.trim().toUpperCase();
    const result = await this.client.deactivateLicense(trimmed, installId);
    if (!result.ok) return result;
    await secureRemove(LICENSE_KEY_STORAGE, LICENSE_KEY_LEGACY);
    this.fetchAndCache().catch(() => {});
    return { ok: true, data: undefined };
  }

  // ─── Payments ──────────────────────────────────────────────────────────────

  /**
   * Open a URL in a new tab, returning a Result instead of throwing.
   * chrome.tabs.create can throw synchronously (missing `tabs` permission /
   * unavailable API) or reject (malformed/blocked URL); public methods must
   * never let that escape — the SDK contract is "never throws".
   */
  private async openTab(url: string): Promise<Result<void>> {
    try {
      await chrome.tabs.create({ url });
      return { ok: true, data: undefined };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'EXTENSION_CONTEXT_INVALID',
          message: err instanceof Error ? err.message : 'tabs.create failed',
        },
      };
    }
  }

  async openCheckout(priceId?: string, opts: { coupon?: string } = {}): Promise<Result<void>> {
    const priceErr = validatePriceId(priceId);
    if (priceErr) return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: priceErr } };
    const couponErr = validateCoupon(opts.coupon);
    if (couponErr) return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: couponErr } };
    const result = await this.client.createCheckout(priceId, { coupon: opts.coupon });
    if (!result.ok) return result;
    const opened = await this.openTab(result.data.url);
    if (!opened.ok) return opened;

    // Start polling for payment completion in the background.
    // After the user pays on Stripe, the webhook takes a few seconds to process.
    // Poll every 3s for up to 2 minutes so onPaid fires as soon as possible.
    this.pollForPayment();

    return { ok: true, data: undefined };
  }

  /**
   * One-time purchase alias. Identical wire path to `openCheckout(priceId)`;
   * the backend decides `mode: 'payment'` vs `mode: 'subscription'` from
   * the price's `type` column. Kept as a distinct method so calling code
   * reads cleanly: `crxpay.purchase('price_lifetime_9')`.
   */
  async purchase(priceId: string): Promise<Result<void>> {
    return this.openCheckout(priceId);
  }

  /**
   * Upsell resolution. Given the id of something the customer just bought
   * (crxpay price id, Stripe price id, or crxpay product id), return the
   * recurring offering package wired as its upsell — or null when nothing
   * should render.
   *
   * Null cases: unknown sku, no upsell configured on the source product,
   * target product has no active recurring price, or the customer already has
   * an active/trialing subscription (cached). The caller just renders the
   * returned package or nothing.
   */
  async showUpsell(afterSku: string): Promise<Result<import('@crxpay/types').OfferingPackage | null>> {
    const offeringsRes = await this.getOfferings();
    if (!offeringsRes.ok) return offeringsRes;
    const all = offeringsRes.data.current?.packages ?? [];

    const source = all.find(p =>
      p.price.id === afterSku ||
      p.price.processorPriceId === afterSku ||
      p.productId === afterSku,
    );
    const upsellProductId = source?.upsellProductId ?? null;
    if (!upsellProductId) return { ok: true, data: null };

    const target = all.find(p =>
      p.productId === upsellProductId && p.price.interval !== null,
    ) ?? null;
    if (!target) return { ok: true, data: null };

    // Skip if the customer already has an active sub — they don't need the
    // upsell. Cache is the source of truth; avoid a network round-trip.
    const cached = await this.cache.read();
    const status = cached?.subscription.status;
    if (status === 'active' || status === 'trialing') {
      return { ok: true, data: null };
    }

    return { ok: true, data: target };
  }

  /** Poll syncSubscription until status changes to paid, or timeout. */
  private pollForPayment(): void {
    // Single-flight: a second openCheckout/changePlan while a poll is already
    // running must not spawn a parallel loop (thundering herd + racing writes).
    if (this.pollActive) return;
    this.pollActive = true;

    const startStatus = this.currentStatus;
    let attempts = 0;
    const maxAttempts = 40; // 40 * 3s = 2 minutes
    const intervalMs = 3000;

    const stop = () => { this.pollActive = false; };

    const poll = () => {
      if (attempts >= maxAttempts) return stop();
      attempts++;

      this.fetchAndCache().then((result) => {
        if (!result.ok) {
          setTimeout(poll, intervalMs);
          return;
        }
        // If status changed to a paid state, stop polling (onPaid already fired in fetchAndCache)
        const paidStates = ['active', 'trialing'];
        if (paidStates.includes(this.currentStatus) && !paidStates.includes(startStatus)) {
          this.log('Payment detected via polling');
          return stop(); // Done — onPaid already fired
        }
        setTimeout(poll, intervalMs);
      }).catch(() => {
        setTimeout(poll, intervalMs);
      });
    };

    // Start after a short delay (give Stripe time to fire the webhook)
    setTimeout(poll, intervalMs);
  }

  async openTrialPage(): Promise<Result<void>> {
    try {
      const url = await this.getHostedPageUrl('trial');
      return this.openTab(url);
    } catch (err) {
      return { ok: false, error: { code: 'EXTENSION_CONTEXT_INVALID', message: err instanceof Error ? err.message : 'openTrialPage failed' } };
    }
  }

  async openLoginPage(): Promise<Result<void>> {
    try {
      const url = await this.getHostedPageUrl('login');
      return this.openTab(url);
    } catch (err) {
      return { ok: false, error: { code: 'EXTENSION_CONTEXT_INVALID', message: err instanceof Error ? err.message : 'openLoginPage failed' } };
    }
  }

  /** Fetch and cache the extensionId from the API (needed for hosted page URLs). */
  private async resolveExtensionId(): Promise<string | null> {
    if (this.extensionId) return this.extensionId;
    const result = await this.client.getInfo();
    if (result.ok) {
      this.extensionId = result.data.extensionId;
      return this.extensionId;
    }
    return null;
  }

  /** Build a hosted page URL with api_key + mode + install_id params. */
  private async getHostedPageUrl(page: 'trial' | 'login' | 'checkout'): Promise<string> {
    const extId = await this.resolveExtensionId();
    const hostedBase = this.config.hostedPageUrl ?? 'https://payment.crxpay.io';
    const mode = resolveMode(this.config.testMode);
    const pagePath = page === 'checkout' ? '' : `/${page}`;
    // install_id propagates so the hosted page can resolve the same sticky
    // experiment-variant assignment the SDK already cached. Without this,
    // pricing experiments (EX-X2) couldn't override the rendered price for
    // the right cohort of visitors.
    const installId = await getInstallId();
    return `${hostedBase}/pay/${extId ?? 'unknown'}${pagePath}?api_key=${this.config.apiKey}&mode=${mode}&install_id=${encodeURIComponent(installId)}`;
  }

  async previewPlanChange(newPriceId: string) {
    return this.client.previewPlanChange(newPriceId);
  }

  async changePlan(newPriceId: string): Promise<Result<{ ok: boolean; processorSubscriptionId: string; status: string }>> {
    const result = await this.client.changePlan(newPriceId);
    if (result.ok) {
      // Stripe will fire subscription.updated; kick off a poll so the cache
      // reflects the new plan without waiting a full refresh interval.
      this.pollForPayment();
    }
    return result;
  }

  async openBillingPortal(): Promise<Result<void>> {
    const result = await this.client.createPortal();
    if (!result.ok) return result;
    return this.openTab(result.data.url);
  }

  /**
   * Open the developer's configured hosted paywall. Devs set this up in the
   * crxpay dashboard (paywall templates) — if none is configured for this
   * extension we fall back to Stripe Checkout with the default plan so the
   * user still has a path to purchase.
   */
  async showPaywall(opts: { plan?: string; coupon?: string } = {}): Promise<Result<void>> {
    const planErr = validatePlan(opts.plan);
    if (planErr) return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: planErr } };
    const couponErr = validateCoupon(opts.coupon);
    if (couponErr) return { ok: false, error: { code: 'NETWORK_UNAVAILABLE', message: couponErr } };
    try {
      const extId = await this.resolveExtensionId();
      const hostedBase = this.config.hostedPageUrl ?? 'https://payment.crxpay.io';
      const mode = resolveMode(this.config.testMode);
      const planParam = opts.plan ? `&plan=${encodeURIComponent(opts.plan)}` : '';
      const couponParam = opts.coupon ? `&coupon=${encodeURIComponent(opts.coupon)}` : '';
      // install_id pinned so EX-X2 pricing experiments target the same cohort
      // the SDK already bucketed (see getHostedPageUrl for context).
      const installId = await getInstallId();
      const url = `${hostedBase}/pay/${extId ?? 'unknown'}?api_key=${this.config.apiKey}&mode=${mode}&install_id=${encodeURIComponent(installId)}${planParam}${couponParam}`;
      return await this.openTab(url);
    } catch {
      return this.openCheckout(opts.plan, { coupon: opts.coupon });
    }
  }

  // ─── Internal ──────────────────────────────────────────────────────────────

  /**
   * Re-arm the refresh alarm in "license mode" (every minute) when the current
   * subscription is license-backed, or revert to the developer-configured
   * cadence otherwise. Chrome's alarm API replaces by name, so calling this on
   * every fetch is cheap. Minimum `periodInMinutes` is 1 in packed extensions.
   */
  private syncAlarmForLicense(licenseBacked: boolean): void {
    const configured =
      this.config.refreshInterval === 'hourly' ? 60
      : this.config.refreshInterval === 'daily' ? 1440
      : typeof this.config.refreshInterval === 'number' ? this.config.refreshInterval
      : 60;
    const period = licenseBacked ? 1 : configured;
    try {
      chrome.alarms.create(ALARM_NAME, { periodInMinutes: period });
    } catch {
      // Test environments may not expose chrome.alarms — ignore.
    }
  }

  /**
   * On boot, check that the persisted license key still parses + checksums
   * cleanly. A tampered key usually means storage corruption; the safest
   * response is to drop it along with the subscription cache so the next
   * getSubscription() hits the network and we re-derive state from the truth.
   */
  private async verifyStoredLicenseKey(): Promise<void> {
    try {
      const key = await secureGet(LICENSE_KEY_STORAGE, LICENSE_KEY_LEGACY);
      if (!key) return;
      if (await verifyKeySignature(key)) return;
      await secureRemove(LICENSE_KEY_STORAGE, LICENSE_KEY_LEGACY);
      await this.cache.invalidate();
      this.log('Stored license key failed offline verification — evicted');
    } catch {
      // Storage access failures are non-fatal; the worst case is a cache
      // that'll be refreshed on next getSubscription.
    }
  }

  /**
   * Seed `currentStatus` from the signed cache exactly once per worker lifetime,
   * before the first transition is computed. Prevents the cold-start none→paid
   * false transition (duplicate onPaid). Best-effort and non-fatal.
   */
  private async ensureStatusSeeded(): Promise<void> {
    if (this.statusSeeded) return;
    this.statusSeeded = true;
    try {
      const cached = await this.cache.read();
      // cache.read() returns { subscription, isStale } — the status lives on
      // the nested subscription, not the top level. Reading cached.status here
      // (undefined) would seed currentStatus to undefined and STILL re-fire
      // onPaid on every cold start, defeating the whole purpose. Seed from a
      // stale entry too — we only need the prior status, not freshness.
      if (cached?.subscription && this.currentStatus === 'none') {
        this.currentStatus = cached.subscription.status;
      }
    } catch {
      // No cache / read failure — fall back to 'none'. Worst case is the legacy
      // behaviour, never a crash.
    }
  }

  private async fetchAndCache(): Promise<Result<Subscription>> {
    // Establish the real prior state before computing any transition.
    await this.ensureStatusSeeded();

    // Pin install_id on the client before the request. ensureInstallRegistered()
    // runs in init() but is fire-and-forget, so on a cold service-worker start
    // the first getSubscription() can race it and send no X-CrxPay-Install-Id
    // header — the server then can't resolve a checkout-created customer and
    // returns 401/empty, so a freshly-paid user momentarily reads "free".
    // getInstallId() is memoized, so this is cheap. Mirrors loadExperiments().
    try {
      const installId = await getInstallId();
      this.client.setInstallContext(installId, getExtensionVersion());
    } catch {
      // Best-effort; ensureInstallRegistered() also sets this.
    }

    const apiResult = await this.client.getSubscription();

    if (!apiResult.ok) {
      this.actor.send({ type: 'NETWORK_ERROR' });
      return apiResult;
    }

    const apiData = apiResult.data;

    // Drive the FSM to the new state
    const previousStatus = this.currentStatus;
    const newStatus = apiData.status as SubscriptionStatus;
    const event = statusToEvent(previousStatus, newStatus);
    if (event) {
      this.actor.send(event);
    }
    // Always advance currentStatus, even when no FSM event maps this specific
    // pair. Otherwise the baseline goes stale and later fetches recompute
    // transitions from the wrong prior state (missed unlocks + double onPaid).
    this.currentStatus = newStatus;

    // Build the typed Subscription object
    const subscription = buildSubscription(apiData);

    // License-backed subs need a sub-minute freshness horizon so dashboard
    // revocation takes effect within the "60-second revoke" promise. Also
    // shorten the background refresh alarm so periodic pulls reflect revokes
    // without the popup needing to be opened.
    const licenseBacked = apiData.licenseBacked === true || !!apiData.seat;
    const ttlMs = licenseBacked ? LICENSE_MAX_AGE_MS : undefined;
    await this.cache.write(subscription, { ttlMs });
    this.syncAlarmForLicense(licenseBacked);

    // Fire subscription change listener if configured
    if (this.config.onSubscriptionUpdated) {
      try {
        this.config.onSubscriptionUpdated(subscription);
      } catch {
        // Listener errors must not crash the SDK
      }
    }

    // Broadcast the transition so UI/content contexts can react via CrxPay.on().
    // Only broadcast on an actual change — a no-op refresh shouldn't fire events.
    if (previousStatus !== newStatus) {
      this.broadcastTransition(previousStatus, newStatus, subscription);
    }

    // Fire onPaid when this fetch crossed the non-paid → paid threshold
    if (isPaidTransition(previousStatus, newStatus)) {
      this.firePaid(subscription);
    }

    this.log(`Subscription updated: ${newStatus}`);
    return { ok: true, data: subscription };
  }

  private broadcastTransition(
    from: SubscriptionStatus,
    to: SubscriptionStatus,
    subscription: Subscription
  ): void {
    const msg: CrxPayEvent = { type: 'CRXPAY_EVENT_TRANSITION', from, to, subscription };
    chrome.runtime.sendMessage(msg).catch(() => {});
  }

  /** Call every local listener + broadcast to other extension contexts. */
  private firePaid(subscription: Subscription): void {
    for (const listener of this.paidListeners) {
      try {
        listener(subscription);
      } catch {
        // Listener errors must not crash the SDK or stop other listeners.
      }
    }
    // Broadcast to popup / options / content script contexts that are also
    // listening via chrome.runtime.onMessage. Fire-and-forget — receivers may
    // not exist, and sendMessage rejects with "no receivers" in that case.
    const msg: CrxPayEvent = { type: 'CRXPAY_EVENT_PAID', subscription };
    chrome.runtime.sendMessage(msg).catch(() => {});
  }

  private log(msg: string): void {
    if (this.config.debug) {
      console.warn(`[crxpay] ${msg}`);
    }
  }
}

export const CrxPay = { configure: CrxPayBackground.configure };
export type { PaidListener };

// ─── Builders ─────────────────────────────────────────────────────────────────

function buildSubscription(api: {
  status: string;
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
  seat?: { used: number; of: number };
  entitlements: Array<{ identifier: string; expiresAt: string | null }>;
}): Subscription {
  const entitlements = api.entitlements.map((e) => ({
    identifier: e.identifier,
    expiresAt: e.expiresAt ? new Date(e.expiresAt) : null,
  }));

  const periodEnd = api.currentPeriodEnd ? new Date(api.currentPeriodEnd) : null;
  const renewsAt = api.renewsAt ? new Date(api.renewsAt) : periodEnd;
  const graceUntil = api.graceUntil
    ? new Date(api.graceUntil)
    : api.isInGracePeriod
      ? periodEnd
      : null;

  return {
    status: api.status as SubscriptionStatus,
    isActive: api.isActive,
    isInGracePeriod: api.isInGracePeriod,
    currentPeriodEnd: periodEnd,
    renewsAt,
    graceUntil,
    cancelAtPeriodEnd: api.cancelAtPeriodEnd,
    trialEnd: api.trialEnd ? new Date(api.trialEnd) : null,
    pausedAt: api.pausedAt ? new Date(api.pausedAt) : null,
    discount: api.discount
      ? {
          code: api.discount.code,
          type: api.discount.type,
          amount: api.discount.amount,
          endsAt: api.discount.endsAt ? new Date(api.discount.endsAt) : null,
        }
      : null,
    seat: api.seat,
    hasEntitlement: (id: string) => entitlements.some((e) => e.identifier === id),
    entitlements,
    _cachedAt: new Date(),
    _source: 'network',
  };
}

function buildUnknownSubscription(): Subscription {
  return {
    status: 'unknown',
    isActive: false,
    isInGracePeriod: false,
    currentPeriodEnd: null,
    renewsAt: null,
    graceUntil: null,
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    hasEntitlement: () => false,
    entitlements: [],
    _cachedAt: new Date(),
    _source: 'network',
  };
}
