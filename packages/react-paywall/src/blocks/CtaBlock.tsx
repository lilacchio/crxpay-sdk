/**
 * Standalone CTA block — a single prominent button. Defaults to opening
 * Stripe Checkout; can be configured to open the PaywallModal instead.
 */
import type { CtaBlock as CtaBlockConfig } from '@crxpay/types';
import { UpgradeButton } from '../components/UpgradeButton.js';
import { usePaywall } from '../hooks.js';

export function CtaBlock({ block }: { block: CtaBlockConfig }) {
  const { open } = usePaywall();
  if (block.action === 'open-paywall') {
    return (
      <div className="crxpay-cta">
        <button type="button" className="crxpay-button" onClick={open}>
          {block.label}
        </button>
      </div>
    );
  }
  return (
    <div className="crxpay-cta">
      <UpgradeButton priceId={block.priceId} hideWhenPaid={false}>
        {block.label}
      </UpgradeButton>
    </div>
  );
}
