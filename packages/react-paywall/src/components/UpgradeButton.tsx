/**
 * <UpgradeButton> — calls openCheckout(priceId?) when clicked.
 *
 * The simplest entry point in the package. Every other component composes
 * this one (PaywallModal renders one per plan; PricingTable embeds it on
 * each card; EntitlementGate's default fallback uses it).
 *
 * Behaviour:
 *  - If `priceId` provided: opens Stripe Checkout for that exact price.
 *  - If omitted: opens the configured hosted paywall (Stripe lets the
 *    customer pick a plan there). In an extension the SDK background
 *    decides; on web the transport sends an empty body.
 *
 * Self-managed loading state — the parent doesn't need to wire `disabled`.
 * If the customer is already paying, this renders nothing by default
 * (`hideWhenPaid={false}` to override).
 */
import { useState, type ReactNode, type CSSProperties } from 'react';
import { useCrxPay, useSubscription } from '../hooks.js';

export interface UpgradeButtonProps {
  /** Stripe price (or crxpay price) id. Omit to open the hosted paywall. */
  priceId?: string;
  /** Visible label. Defaults to "Upgrade". */
  children?: ReactNode;
  /** "primary" (default), "outline", "ghost". */
  variant?: 'primary' | 'outline' | 'ghost';
  /** "md" (default) or "sm". */
  size?: 'md' | 'sm';
  /** Hide when subscription is active or trialing. Default: true. */
  hideWhenPaid?: boolean;
  /** Class added in addition to .crxpay-button. */
  className?: string;
  style?: CSSProperties;
  /** Fired after openCheckout resolves successfully. Use to track conversion. */
  onCheckoutOpened?: () => void;
  /** Fired when openCheckout throws. The button surfaces the error inline too. */
  onError?: (err: Error) => void;
  /** Disable explicitly (overrides internal loading). */
  disabled?: boolean;
}

export function UpgradeButton({
  priceId,
  children = 'Upgrade',
  variant = 'primary',
  size = 'md',
  hideWhenPaid = true,
  className,
  style,
  onCheckoutOpened,
  onError,
  disabled,
}: UpgradeButtonProps) {
  const { transport } = useCrxPay();
  const { isActive, isTrialing } = useSubscription();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hideWhenPaid && (isActive || isTrialing)) return null;

  async function handle() {
    setLoading(true);
    setError(null);
    try {
      await transport.openCheckout(priceId);
      onCheckoutOpened?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open checkout';
      setError(message);
      onError?.(err as Error);
    } finally {
      setLoading(false);
    }
  }

  const cls = ['crxpay-button', className].filter(Boolean).join(' ');

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'stretch' }}>
      <button
        type="button"
        onClick={handle}
        disabled={disabled || loading}
        data-variant={variant === 'primary' ? undefined : variant}
        data-size={size === 'md' ? undefined : size}
        className={cls}
        style={style}
        aria-busy={loading || undefined}
      >
        {loading ? <Spinner /> : children}
      </button>
      {error && (
        <span
          role="alert"
          style={{
            marginTop: 6,
            fontSize: 11,
            color: 'var(--crxpay-danger)',
            textAlign: 'center',
          }}
        >
          {error}
        </span>
      )}
    </span>
  );
}

function Spinner() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={16}
      height={16}
      aria-hidden
      style={{ animation: 'crxpay-spin 0.8s linear infinite' }}
    >
      <style>{`@keyframes crxpay-spin { to { transform: rotate(360deg); } }`}</style>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" fill="none" />
    </svg>
  );
}
