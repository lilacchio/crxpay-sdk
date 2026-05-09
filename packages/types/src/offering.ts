/**
 * Offerings — the RevenueCat-equivalent API for dynamically fetching available
 * products from the server. Extension developers call `CrxPay.getOfferings()`
 * to get the current products configured in their dashboard, then use them to
 * render a paywall — without hardcoding price IDs in their extension source.
 *
 * Hierarchy:
 *   Offering (named collection, e.g. "default")
 *     └── Package[] (Monthly, Annual, Lifetime, etc.)
 *           └── Product + Price (the actual Stripe/Paddle product)
 */

export type PackageType =
  | 'monthly'
  | 'annual'
  | 'lifetime'
  | 'weekly'
  | 'custom';

export interface OfferingPrice {
  id: string;            // crxpay price ID
  processorPriceId: string; // Stripe price_id / Paddle price ID
  currency: string;
  amountCents: number;
  interval: 'month' | 'year' | null; // null = one-time / lifetime
  trialDays: number;
  /** Customer-facing label distinguishing prices that share the same interval
   *  (e.g. "Starter", "Pro", "Team" all monthly). Falls back to interval
   *  label when null. Stored locally and mirrored to Stripe price.nickname. */
  nickname?: string | null;
  /** Pay-what-you-want bounds (one-time only). All three set together. */
  minAmountCents?: number | null;
  maxAmountCents?: number | null;
  presetAmountCents?: number | null;
}

export interface OfferingBundle {
  id: string;
  /** Strikethrough/compare-at value in cents. Null = no strikethrough. */
  compareAtCents: number | null;
  /** crxpay product IDs this bundle unlocks (2+). */
  productIds: string[];
}

export interface OfferingPackage {
  id: string;
  type: PackageType;     // 'monthly' | 'annual' | 'lifetime' etc.
  identifier: string;    // e.g. '$rc_monthly', '$rc_annual', or custom string
  productId: string;     // crxpay product ID
  productName: string;
  price: OfferingPrice;
  /** Populated when this package's price is backed by a bundle SKU. */
  bundle?: OfferingBundle | null;
  /**
   * If set, the SDK should offer this crxpay product id as a recurring upsell
   * after the customer completes a one-time purchase of this package.
   * `crxpay.showUpsell({ afterSku })` uses this to decide what to render.
   */
  upsellProductId?: string | null;
}

export interface Offering {
  identifier: string;    // 'default' or custom (e.g. 'sale', 'annual_promo')
  packages: OfferingPackage[];
}

export interface Offerings {
  /** The offering configured as "default" in the dashboard. */
  current: Offering | null;
  /** All offerings keyed by identifier. */
  all: Record<string, Offering>;
}
