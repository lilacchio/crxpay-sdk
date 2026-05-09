/**
 * Cosmetic-grid block — game-shop style locked-item grid. Items are visually
 * locked behind a single CTA (the paywall itself); clicking the grid does
 * NOT open Stripe — pair with a CtaBlock or PlansBlock to provide the
 * actual purchase flow.
 */
import type { CosmeticGridBlock as CosmeticGridBlockConfig } from '@crxpay/types';

export function CosmeticGridBlock({ block }: { block: CosmeticGridBlockConfig }) {
  return (
    <section className="crxpay-cosmetic">
      {block.title && <h2 className="crxpay-cosmetic__title">{block.title}</h2>}
      <div className="crxpay-cosmetic__grid">
        {block.items.map((item, i) => (
          <div
            key={i}
            className="crxpay-cosmetic__item"
            data-rarity={item.rarity ?? 'common'}
          >
            {item.imageUrl && <img src={item.imageUrl} alt={item.name} />}
            {item.rarity && item.rarity !== 'common' && (
              <span className="crxpay-cosmetic__rarity">{item.rarity}</span>
            )}
            <span className="crxpay-cosmetic__name">{item.name}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
