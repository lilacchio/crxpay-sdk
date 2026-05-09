/** Tiny formatting helpers shared between components. */

import type { OfferingPackage } from '@crxpay/types';

export function formatPrice(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  } catch {
    // Defensive — bad currency code shouldn't crash the paywall.
    return `$${(cents / 100).toFixed(2)}`;
  }
}

export function intervalLabel(interval: 'month' | 'year' | null | undefined): string {
  if (interval === 'month') return '/month';
  if (interval === 'year') return '/year';
  return '';
}

export function intervalWord(interval: 'month' | 'year' | null | undefined): string {
  if (interval === 'month') return 'monthly';
  if (interval === 'year') return 'annually';
  return 'one-time';
}

/**
 * Three-tier customer-facing label for a package, identical to the hosted page's
 * fallback chain: nickname → productName → interval. Keeps drop-in components
 * visually consistent with /pay/[extensionId] so users see the same copy
 * whether they hit a paywall in the popup or open the hosted checkout.
 */
export function packageLabel(pkg: OfferingPackage): string {
  const nick = pkg.price.nickname?.trim();
  if (nick) return nick;
  if (pkg.productName) return pkg.productName;
  if (pkg.price.interval === 'month') return 'Monthly';
  if (pkg.price.interval === 'year') return 'Yearly';
  return 'Lifetime';
}

/** Per-month equivalent in cents for "save X%" calculations on yearly plans. */
export function monthlyEquivalent(pkg: OfferingPackage): number {
  if (pkg.price.interval === 'year') return pkg.price.amountCents / 12;
  return pkg.price.amountCents;
}

/**
 * Pick the package the paywall should highlight. Preference: yearly →
 * lifetime → first.
 */
export function pickRecommendedPackage<T extends OfferingPackage>(packages: T[]): T | null {
  if (packages.length === 0) return null;
  return (
    packages.find((p) => p.price.interval === 'year')
    ?? packages.find((p) => !p.price.interval)
    ?? packages[0]
    ?? null
  );
}
