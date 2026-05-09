/**
 * Trust block — pill row of trust badges.
 * `kind` selects a pre-baked SVG icon; `custom` falls back to a plain check.
 */
import type { TrustBlock as TrustBlockConfig } from '@crxpay/types';

const ICONS: Record<string, React.ReactNode> = {
  ssl: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4" strokeLinecap="round" />
    </svg>
  ),
  pci: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="M12 3 4 7v5c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V7l-8-4Z" />
      <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  refund: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="M3 12a9 9 0 1 0 3-6.7" strokeLinecap="round" />
      <path d="M3 4v6h6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  'no-data': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.5 5.5 18.5 18.5" strokeLinecap="round" />
    </svg>
  ),
  'cancel-anytime': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="M3 12a9 9 0 1 0 3-6.7" strokeLinecap="round" />
      <path d="M3 4v6h6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  custom: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="m5 12 5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

export function TrustBlock({ block }: { block: TrustBlockConfig }) {
  return (
    <section className="crxpay-trust">
      {block.title && <p className="crxpay-trust__title">{block.title}</p>}
      <div className="crxpay-trust__list">
        {block.badges.map((badge, i) => (
          <span key={i} className="crxpay-trust__badge">
            {ICONS[badge.kind] ?? ICONS.custom}
            {badge.label}
          </span>
        ))}
      </div>
    </section>
  );
}
