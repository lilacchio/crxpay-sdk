/**
 * <CrxPayProvider> — root context wrapper for every component in this package.
 *
 * Responsibilities:
 *  1. Create the right Transport for the runtime context (extension vs web).
 *  2. Hold the live subscription snapshot so hooks render synchronously.
 *  3. Resolve and inject the active theme as CSS custom properties on a
 *     wrapping element (every component reads `var(--crxpay-*)`).
 *  4. Expose programmatic paywall open/close so usePaywall() works anywhere
 *     in the tree without prop-drilling.
 *
 * Typical use in a Chrome extension popup:
 *   import { CrxPayProvider } from '@crxpay/react-paywall';
 *   import '@crxpay/react-paywall/styles.css';
 *   <CrxPayProvider apiKey="crxpay_pub_…"> <App /> </CrxPayProvider>
 *
 * On a web app you must also pass `customerEmail` so the transport can read
 * the right subscription. In an extension, the SDK background owns identity.
 */
import { createContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Subscription } from '@crxpay/types';
import { createExtensionTransport, createWebTransport, detectContext, type Transport, type TransportContext } from './transport/index.js';
import { resolveTheme, themeToCssVars, type BrandTheme } from './theme.js';

export interface CrxPayContextValue {
  transport: Transport;
  context: TransportContext;
  subscription: Subscription | null;
  /** True until the first subscription read resolves. */
  loading: boolean;
  /** Last error from the transport (refresh, identify, …). null when healthy. */
  error: Error | null;
  refresh: () => Promise<void>;
  /** Programmatic paywall control — back-store for usePaywall(). */
  paywallOpen: boolean;
  openPaywall: () => void;
  closePaywall: () => void;
  /** The resolved theme — components need this for accent-driven inline styles
   *  (e.g. framer-motion variants that interpolate colour). */
  theme: BrandTheme;
}

export const CrxPayContext = createContext<CrxPayContextValue | null>(null);

export interface CrxPayProviderProps {
  /** Public API key from the dashboard (`crxpay_pub_*`). */
  apiKey: string;
  /** Identified customer email. Optional in extensions (background owns identity). */
  customerEmail?: string;
  /** Override the auto-detected context. Useful for SSR or storybook. */
  context?: TransportContext;
  /** Live vs test mode. Defaults to 'live' in production, mirrors the SDK in extensions. */
  mode?: 'live' | 'test';
  /** Override the API origin (defaults to api.crxpay.io for web). */
  apiBase?: string;
  /** Where Stripe Checkout should redirect on success/cancel (web context). */
  successUrl?: string;
  cancelUrl?: string;
  /** Partial theme override on top of the defaults. Pass a brand colour for the
   *  90%-case override: `theme={{ accent: '#16A34A' }}`. */
  theme?: Partial<BrandTheme>;
  /** Inject a custom transport (advanced — used by tests + the dashboard preview). */
  transport?: Transport;
  children: ReactNode;
}

export function CrxPayProvider({
  apiKey,
  customerEmail,
  context: contextOverride,
  mode = 'live',
  apiBase,
  successUrl,
  cancelUrl,
  theme: themeOverride,
  transport: transportOverride,
  children,
}: CrxPayProviderProps) {
  const context = contextOverride ?? detectContext();
  const theme = useMemo(() => {
    const base = resolveTheme(themeOverride);
    // borderActive defaults to accent unless explicitly set, so the selected
    // plan border tracks the brand colour out of the box.
    return { ...base, borderActive: themeOverride?.borderActive ?? base.accent };
  }, [themeOverride]);

  // Transport instance is stable for the lifetime of the provider — recreating
  // it on prop change would tear down listeners + customer tokens. Consumers
  // who need to swap apiKey at runtime should remount the provider.
  const transportRef = useRef<Transport | null>(null);
  if (!transportRef.current) {
    transportRef.current = transportOverride
      ?? (context === 'extension'
        ? createExtensionTransport()
        : createWebTransport({ apiKey, apiBase, mode, customerEmail, successUrl, cancelUrl }));
  }
  const transport = transportRef.current;

  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = transport.onSubscriptionChange((sub) => {
      if (!active) return;
      setSubscription(sub);
      setLoading(false);
    });
    transport.getSubscription()
      .then((sub) => { if (active) { setSubscription(sub); setLoading(false); } })
      .catch((err) => { if (active) { setError(err as Error); setLoading(false); } });
    return () => { active = false; unsubscribe(); };
  }, [transport]);

  const value = useMemo<CrxPayContextValue>(() => ({
    transport,
    context,
    subscription,
    loading,
    error,
    refresh: async () => {
      setError(null);
      try {
        const sub = await transport.syncSubscription();
        setSubscription(sub);
      } catch (err) {
        setError(err as Error);
      }
    },
    paywallOpen,
    openPaywall: () => setPaywallOpen(true),
    closePaywall: () => setPaywallOpen(false),
    theme,
  }), [transport, context, subscription, loading, error, paywallOpen, theme]);

  return (
    <div data-crxpay-root="" style={themeToCssVars(theme)}>
      <CrxPayContext.Provider value={value}>{children}</CrxPayContext.Provider>
    </div>
  );
}
