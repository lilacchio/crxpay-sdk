/**
 * <EntitlementGate> — feature-gate wrapper.
 *
 * Renders `children` if the customer has the named entitlement, otherwise
 * renders `fallback`. The default fallback is a small "Upgrade to unlock"
 * card that opens the <PaywallModal> when clicked — so the simplest possible
 * gating call is just:
 *
 *   <EntitlementGate entitlement="pro">
 *     <ProOnlyFeature />
 *   </EntitlementGate>
 *
 * While the subscription is loading the gate renders the `loading` slot
 * (a thin skeleton by default). If you want the gated content to flash
 * during load instead, pass `loading={children}`.
 */
import type { ReactNode } from 'react';
import { useEntitlement, usePaywall } from '../hooks.js';

export interface EntitlementGateProps {
  /** Entitlement identifier (matches the dashboard `Entitlements` page). */
  entitlement: string;
  /** Content shown when entitled. */
  children: ReactNode;
  /** Shown when not entitled. Default: small upgrade prompt. */
  fallback?: ReactNode;
  /** Shown until the subscription read resolves. Default: skeleton. */
  loading?: ReactNode;
  /** When the default fallback is used, this is the CTA copy. */
  ctaLabel?: string;
  /** Custom message above the upgrade CTA in the default fallback. */
  message?: ReactNode;
}

export function EntitlementGate({
  entitlement,
  children,
  fallback,
  loading,
  ctaLabel = 'Upgrade to unlock',
  message = 'This feature is part of a paid plan.',
}: EntitlementGateProps) {
  const { granted, loading: isLoading } = useEntitlement(entitlement);

  if (isLoading) {
    return <>{loading ?? <DefaultLoading />}</>;
  }
  if (granted) {
    return <>{children}</>;
  }
  return <>{fallback ?? <DefaultFallback ctaLabel={ctaLabel} message={message} />}</>;
}

function DefaultLoading() {
  return (
    <div
      aria-hidden
      className="crxpay-skeleton"
      style={{ height: 96, width: '100%', borderRadius: 'var(--crxpay-radius)' }}
    />
  );
}

function DefaultFallback({ ctaLabel, message }: { ctaLabel: string; message: ReactNode }) {
  const { open } = usePaywall();
  return (
    <div
      className="crxpay-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 12,
        background: 'linear-gradient(180deg, var(--crxpay-surface) 0%, var(--crxpay-surface-muted) 100%)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <LockIcon />
        <span style={{ fontSize: 13, color: 'var(--crxpay-text-muted)' }}>{message}</span>
      </div>
      <button type="button" className="crxpay-button" data-size="sm" onClick={open}>
        {ctaLabel}
      </button>
    </div>
  );
}

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--crxpay-text-faint)" strokeWidth="2" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4" />
    </svg>
  );
}
