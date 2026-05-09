/**
 * <ManageSubscriptionLink> — anchor that opens the Stripe Billing Portal.
 *
 * Renders nothing if the customer has no active or trialing subscription
 * (no portal to link to). Override with `alwaysShow` if you want to render
 * the link in a permanent footer.
 */
import { useState, type ReactNode, type CSSProperties } from 'react';
import { useCrxPay, useSubscription } from '../hooks.js';

export interface ManageSubscriptionLinkProps {
  children?: ReactNode;
  /** Show the link even if subscription isn't active. Default: false. */
  alwaysShow?: boolean;
  className?: string;
  style?: CSSProperties;
  onError?: (err: Error) => void;
}

export function ManageSubscriptionLink({
  children = 'Manage subscription',
  alwaysShow = false,
  className,
  style,
  onError,
}: ManageSubscriptionLinkProps) {
  const { transport } = useCrxPay();
  const { isActive, isTrialing } = useSubscription();
  const [busy, setBusy] = useState(false);

  if (!alwaysShow && !isActive && !isTrialing) return null;

  async function handle(e: React.MouseEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await transport.openBillingPortal();
    } catch (err) {
      onError?.(err as Error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <a
      href="#"
      onClick={handle}
      aria-busy={busy || undefined}
      className={className}
      style={{
        color: 'var(--crxpay-accent)',
        fontWeight: 600,
        fontSize: 13,
        textDecoration: 'none',
        cursor: busy ? 'wait' : 'pointer',
        ...style,
      }}
    >
      {busy ? 'Opening…' : children}
    </a>
  );
}
