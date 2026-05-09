/**
 * Public hooks. Every component this package ships is built on top of these,
 * and consumers use them directly to make their own UI.
 *
 * Designed so that you can drop a hook into any component without worrying
 * about the active runtime context — the provider already chose the right
 * transport.
 */
import { useContext, useEffect, useState } from 'react';
import type { Offering, Offerings, Subscription } from '@crxpay/types';
import { CrxPayContext, type CrxPayContextValue } from './provider.js';

/**
 * Raw context accessor. Throws if rendered outside <CrxPayProvider>, since
 * silently returning null tends to mask wiring bugs.
 */
export function useCrxPay(): CrxPayContextValue {
  const ctx = useContext(CrxPayContext);
  if (!ctx) {
    throw new Error(
      '[crxpay] useCrxPay() called outside <CrxPayProvider>. ' +
      'Wrap your tree in <CrxPayProvider apiKey="…">.',
    );
  }
  return ctx;
}

/**
 * Current subscription snapshot. Re-renders on every transport change.
 *
 * Returns `{ subscription: null, loading: true }` until the first read
 * resolves, then a populated object with helpers.
 */
export interface UseSubscriptionResult {
  subscription: Subscription | null;
  loading: boolean;
  error: Error | null;
  isActive: boolean;
  isTrialing: boolean;
  /** Force-refresh from the network (bypassing cache). */
  refresh: () => Promise<void>;
}

export function useSubscription(): UseSubscriptionResult {
  const { subscription, loading, error, refresh } = useCrxPay();
  return {
    subscription,
    loading,
    error,
    isActive: subscription?.status === 'active',
    isTrialing: subscription?.status === 'trialing',
    refresh,
  };
}

/**
 * Boolean check for a single entitlement. Designed for the common feature-
 * gate pattern: `if (useEntitlement('pro')) renderProFeature()`.
 *
 * Returns `false` while loading. Use `loading` if you need to show a
 * skeleton — most consumers don't care.
 */
export interface UseEntitlementResult {
  granted: boolean;
  loading: boolean;
}

export function useEntitlement(identifier: string): UseEntitlementResult {
  const { subscription, loading } = useCrxPay();
  return {
    granted: subscription?.hasEntitlement(identifier) ?? false,
    loading,
  };
}

/**
 * Offerings (products + prices). Fetched once on mount and cached for the
 * lifetime of the provider — offerings rarely change, and the SDK already
 * KV-caches them server-side.
 */
export interface UseOfferingsResult {
  offerings: Offerings | null;
  /** Convenience: the default ('current') offering. Most apps use this directly. */
  current: Offering | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

export function useOfferings(): UseOfferingsResult {
  const { transport } = useCrxPay();
  const [offerings, setOfferings] = useState<Offerings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const o = await transport.getOfferings();
      setOfferings(o);
    } catch (err) {
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    transport.getOfferings()
      .then((o) => { if (active) { setOfferings(o); setLoading(false); } })
      .catch((err) => { if (active) { setError(err as Error); setLoading(false); } });
    return () => { active = false; };
  }, [transport]);

  return {
    offerings,
    current: offerings?.current ?? null,
    loading,
    error,
    refresh: load,
  };
}

/**
 * Programmatic paywall control. The <PaywallModal> component reads its open
 * state from this hook (via the provider), so consumers can trigger it from
 * anywhere — a button click, a feature gate, a setTimeout — without props.
 *
 * @example
 *   const { open } = usePaywall();
 *   <button onClick={open}>Upgrade</button>
 */
export interface UsePaywallResult {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export function usePaywall(): UsePaywallResult {
  const { paywallOpen, openPaywall, closePaywall } = useCrxPay();
  return {
    isOpen: paywallOpen,
    open: openPaywall,
    close: closePaywall,
  };
}
