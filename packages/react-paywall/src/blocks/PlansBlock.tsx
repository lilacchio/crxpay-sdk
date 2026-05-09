/**
 * Plans block — wraps PricingTable, adds tier-ladder + compact-list layouts.
 *
 * `cards` (default) reuses PricingTable verbatim. The other two layouts are
 * lightweight alt-renderers for game (ladder) + content-dense (compact)
 * paywalls — both still call openCheckout on selection.
 */
import { useState } from 'react';
import type { PlansBlock as PlansBlockConfig, OfferingPackage } from '@crxpay/types';
import { useCrxPay, useOfferings } from '../hooks.js';
import { PricingTable } from '../components/PricingTable.js';
import { formatPrice, intervalLabel, packageLabel, pickRecommendedPackage } from '../lib/format.js';

export function PlansBlock({ block }: { block: PlansBlockConfig }) {
  const layout = block.layout ?? 'cards';
  const ctaLabel = block.ctaLabel ?? 'Choose plan';

  if (layout === 'cards') {
    return <PricingTable hideWhenPaid={false} ctaLabel={ctaLabel} />;
  }
  if (layout === 'tier-ladder') return <TierLadder block={block} />;
  if (layout === 'compact-list') return <CompactList block={block} ctaLabel={ctaLabel} />;
  return null;
}

function TierLadder({ block }: { block: PlansBlockConfig }) {
  const { transport } = useCrxPay();
  const { current, loading } = useOfferings();
  if (loading || !current) return null;
  return (
    <div className="crxpay-plans-ladder">
      {current.packages.map((pkg, i) => (
        <button
          key={pkg.id}
          type="button"
          className="crxpay-plans-ladder__row"
          onClick={() => transport.openCheckout(pkg.id).catch(() => undefined)}
          aria-label={`${packageLabel(pkg)} ${formatPrice(pkg.price.amountCents, pkg.price.currency)}`}
        >
          <span className="crxpay-plans-ladder__tier">{i + 1}</span>
          <div className="crxpay-plans-ladder__main">
            <p className="crxpay-plans-ladder__name">{packageLabel(pkg)}</p>
            <p className="crxpay-plans-ladder__price">
              {formatPrice(pkg.price.amountCents, pkg.price.currency)} {intervalLabel(pkg.price.interval)}
            </p>
          </div>
        </button>
      ))}
      <CtaForRecommended packages={current.packages} ctaLabel={block.ctaLabel ?? 'Unlock'} />
    </div>
  );
}

function CompactList({ block, ctaLabel }: { block: PlansBlockConfig; ctaLabel: string }) {
  const { transport } = useCrxPay();
  const { current, loading } = useOfferings();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  void block;
  if (loading || !current) return null;
  const recommended = pickRecommendedPackage(current.packages);
  const active = selectedId ?? recommended?.id ?? current.packages[0]?.id;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="crxpay-plans-compact">
        {current.packages.map((pkg) => (
          <button
            key={pkg.id}
            type="button"
            className="crxpay-plans-compact__row"
            data-recommended={pkg.id === active || undefined}
            onClick={() => setSelectedId(pkg.id)}
          >
            <span className="crxpay-plans-compact__name">{packageLabel(pkg)}</span>
            <span className="crxpay-plans-compact__amount">
              {formatPrice(pkg.price.amountCents, pkg.price.currency)}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="crxpay-button"
        onClick={() => active && transport.openCheckout(active).catch(() => undefined)}
      >
        {ctaLabel}
      </button>
    </div>
  );
}

function CtaForRecommended({ packages, ctaLabel }: { packages: OfferingPackage[]; ctaLabel: string }) {
  const { transport } = useCrxPay();
  const recommended = pickRecommendedPackage(packages);
  if (!recommended) return null;
  return (
    <button
      type="button"
      className="crxpay-button"
      style={{ marginTop: 6, alignSelf: 'stretch' }}
      onClick={() => transport.openCheckout(recommended.id).catch(() => undefined)}
    >
      {ctaLabel}
    </button>
  );
}
