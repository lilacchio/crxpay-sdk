/**
 * <PricingTable> — renders an offering's packages as a card grid.
 *
 * Composes UpgradeButton — each card is a self-contained "tap to subscribe"
 * unit. Auto-highlights the recommended package (yearly preferred) and shows
 * "Save X%" when both monthly and yearly variants exist.
 *
 * Pass `offering` directly to override the auto-fetched current offering, or
 * omit it entirely and the component will pull `useOfferings().current`.
 */
import type { CSSProperties } from 'react';
import type { Offering, OfferingPackage } from '@crxpay/types';
import { useOfferings } from '../hooks.js';
import { UpgradeButton } from './UpgradeButton.js';
import {
  formatPrice,
  intervalLabel,
  monthlyEquivalent,
  packageLabel,
  pickRecommendedPackage,
} from '../lib/format.js';

export interface PricingTableProps {
  /** Override the offering to render. Default: useOfferings().current. */
  offering?: Offering | null;
  /** CTA copy on each card. Default: "Choose plan". */
  ctaLabel?: string;
  /** When true, hides cards once the customer has an active subscription. */
  hideWhenPaid?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function PricingTable({
  offering: offeringProp,
  ctaLabel = 'Choose plan',
  hideWhenPaid = false,
  className,
  style,
}: PricingTableProps) {
  const { current, loading, error } = useOfferings();
  const offering = offeringProp ?? current;

  if (loading && !offering) {
    return (
      <div className={['crxpay-pricing-grid', className].filter(Boolean).join(' ')} style={style}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="crxpay-pricing-card" aria-hidden>
            <div className="crxpay-skeleton" style={{ height: 18, width: '40%' }} />
            <div className="crxpay-skeleton" style={{ height: 32, width: '60%' }} />
            <div className="crxpay-skeleton" style={{ height: 44, width: '100%' }} />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" style={{ color: 'var(--crxpay-danger)', fontSize: 13, padding: 12 }}>
        Couldn&apos;t load plans: {error.message}
      </div>
    );
  }
  if (!offering || offering.packages.length === 0) {
    return (
      <div style={{ color: 'var(--crxpay-text-muted)', fontSize: 13, padding: 12 }}>
        No plans available yet.
      </div>
    );
  }

  const recommended = pickRecommendedPackage(offering.packages);
  const monthly = offering.packages.find((p) => p.price.interval === 'month');
  const yearly = offering.packages.find((p) => p.price.interval === 'year');

  let yearlySavingsPct = 0;
  if (monthly && yearly) {
    const monthlyEq = monthlyEquivalent(yearly);
    yearlySavingsPct = Math.max(0, Math.round(((monthly.price.amountCents - monthlyEq) / monthly.price.amountCents) * 100));
  }

  return (
    <div className={['crxpay-pricing-grid', className].filter(Boolean).join(' ')} style={style}>
      {offering.packages.map((pkg) => (
        <PackageCard
          key={pkg.id}
          pkg={pkg}
          isRecommended={pkg.id === recommended?.id}
          yearlySavingsPct={pkg.price.interval === 'year' ? yearlySavingsPct : 0}
          ctaLabel={ctaLabel}
          hideWhenPaid={hideWhenPaid}
        />
      ))}
    </div>
  );
}

function PackageCard({
  pkg,
  isRecommended,
  yearlySavingsPct,
  ctaLabel,
  hideWhenPaid,
}: {
  pkg: OfferingPackage;
  isRecommended: boolean;
  yearlySavingsPct: number;
  ctaLabel: string;
  hideWhenPaid: boolean;
}) {
  return (
    <div className="crxpay-pricing-card" data-recommended={isRecommended || undefined}>
      {isRecommended && (
        <span
          className="crxpay-badge"
          data-variant="accent"
          style={{ position: 'absolute', top: 16, right: 16 }}
        >
          Best value
        </span>
      )}
      <h3 className="crxpay-pricing-card__name">{packageLabel(pkg)}</h3>
      <div className="crxpay-pricing-card__price">
        <span className="crxpay-pricing-card__amount">{formatPrice(pkg.price.amountCents, pkg.price.currency)}</span>
        <span className="crxpay-pricing-card__interval">{intervalLabel(pkg.price.interval)}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 12.5, color: 'var(--crxpay-text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {pkg.price.interval === 'year' && yearlySavingsPct > 0 && (
          <li style={{ color: 'var(--crxpay-success)', fontWeight: 600 }}>Save {yearlySavingsPct}% vs monthly</li>
        )}
        {pkg.price.trialDays > 0 && <li>{pkg.price.trialDays}-day free trial</li>}
        {!pkg.price.interval && <li>One-time payment · keep forever</li>}
      </ul>
      <UpgradeButton priceId={pkg.id} hideWhenPaid={hideWhenPaid}>
        {ctaLabel}
      </UpgradeButton>
    </div>
  );
}
