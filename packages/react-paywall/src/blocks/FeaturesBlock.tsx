/**
 * Features block — N-column grid of icon + title + description.
 * Icon string is rendered verbatim — emoji, lucide name, or asset URL all
 * work; the renderer doesn't try to be clever (so a developer with a custom
 * icon font can use any glyph). Asset URLs are detected as `<img>`.
 */
import type { FeaturesBlock as FeaturesBlockConfig } from '@crxpay/types';

function Icon({ value }: { value: string | undefined }) {
  if (!value) return null;
  if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/')) {
    return <img src={value} alt="" aria-hidden style={{ width: 18, height: 18 }} />;
  }
  return <span aria-hidden>{value}</span>;
}

export function FeaturesBlock({ block }: { block: FeaturesBlockConfig }) {
  const cols = block.columns ?? 2;
  return (
    <section className="crxpay-features">
      {block.title && <h2 className="crxpay-features__title">{block.title}</h2>}
      <div className="crxpay-features__grid" data-columns={cols}>
        {block.items.map((item, i) => (
          <div key={i} className="crxpay-features__item">
            {item.icon && (
              <span className="crxpay-features__icon">
                <Icon value={item.icon} />
              </span>
            )}
            <div>
              <p className="crxpay-features__item-title">{item.title}</p>
              {item.description && (
                <p className="crxpay-features__item-desc">{item.description}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
