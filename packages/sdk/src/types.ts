export interface CrxPayConfig {
  apiKey: string;
  /** How often to refresh subscription from network. Default: 'hourly'. Uses chrome.alarms. */
  refreshInterval?: 'hourly' | 'daily' | number;
  debug?: boolean;
  baseUrl?: string;
  /** URL of the hosted payment/trial/login pages. Default: https://crxpay-dashboard.vercel.app */
  hostedPageUrl?: string;
  /**
   * Test vs live Stripe mode.
   *   - `true` — force test mode (uses Stripe test keys, isolated sandbox data).
   *   - `false` — force live mode.
   *   - `'auto'` (default) — auto-detect: test mode on unpacked extensions,
   *     live on store-installed ones.
   */
  testMode?: boolean | 'auto';
  /**
   * Called whenever the subscription state changes (from webhook push or network refresh).
   * Equivalent to RevenueCat's `onCustomerInfoUpdated` listener.
   */
  onSubscriptionUpdated?: (subscription: import('@crxpay/types').Subscription) => void;
}

export type Mode = 'test' | 'live';

export type CrxPayErrorCode =
  | 'NETWORK_UNAVAILABLE'
  | 'CACHE_TAMPERED'
  | 'INVALID_API_KEY'
  | 'CUSTOMER_NOT_IDENTIFIED'
  | 'OFFERINGS_UNAVAILABLE'
  | 'PAYMENT_PROCESSOR_ERROR'
  | 'RATE_LIMITED'
  | 'EXTENSION_CONTEXT_INVALID';

export interface CrxPayError {
  code: CrxPayErrorCode;
  message: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: CrxPayError };
