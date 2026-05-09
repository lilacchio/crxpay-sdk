/**
 * Hero block — eyebrow + headline + subhead + optional badge + optional image.
 * Game-style themes opt into `useDisplayFont` so headlines render in the
 * theme's display font (pixel/arcade type) instead of the body stack.
 */
import type { HeroBlock as HeroBlockConfig } from '@crxpay/types';

export function HeroBlock({ block }: { block: HeroBlockConfig }) {
  return (
    <section className="crxpay-hero">
      {block.imageUrl && (
        <img className="crxpay-hero__image" src={block.imageUrl} alt="" aria-hidden />
      )}
      {block.eyebrow && <p className="crxpay-hero__eyebrow">{block.eyebrow}</p>}
      <div className="crxpay-hero__badge-row">
        <h1
          className="crxpay-hero__headline"
          data-display={block.useDisplayFont || undefined}
        >
          {block.headline}
        </h1>
        {block.badge && (
          <span
            className="crxpay-badge"
            data-variant={block.badge.tone ?? 'accent'}
          >
            {block.badge.label}
          </span>
        )}
      </div>
      {block.subheadline && <p className="crxpay-hero__subheadline">{block.subheadline}</p>}
    </section>
  );
}
