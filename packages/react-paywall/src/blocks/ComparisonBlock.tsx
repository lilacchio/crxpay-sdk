/**
 * Comparison block — Notion-style feature matrix.
 * `boolean` cells render ✓ / —; strings pass through. Columns auto-fit so
 * two-column (Free vs Pro) and three-column (Free / Pro / Team) work
 * without configuration.
 */
import type { ComparisonBlock as ComparisonBlockConfig } from '@crxpay/types';

export function ComparisonBlock({ block }: { block: ComparisonBlockConfig }) {
  const gridTemplate = `1.6fr ${'1fr '.repeat(block.columns.length).trim()}`;
  return (
    <section className="crxpay-comparison">
      {block.title && <h2 className="crxpay-comparison__title">{block.title}</h2>}
      <div className="crxpay-comparison__table">
        <div
          className="crxpay-comparison__row"
          data-header="true"
          style={{ gridTemplateColumns: gridTemplate }}
        >
          <div className="crxpay-comparison__cell crxpay-comparison__cell--feature crxpay-comparison__cell--header">
            Feature
          </div>
          {block.columns.map((col) => (
            <div
              key={col}
              className="crxpay-comparison__cell crxpay-comparison__cell--header"
            >
              {col}
            </div>
          ))}
        </div>
        {block.rows.map((row, i) => (
          <div
            key={i}
            className="crxpay-comparison__row"
            style={{ gridTemplateColumns: gridTemplate }}
          >
            <div className="crxpay-comparison__cell crxpay-comparison__cell--feature">
              {row.feature}
            </div>
            {row.values.slice(0, block.columns.length).map((val, j) => (
              <div key={j} className="crxpay-comparison__cell">
                {typeof val === 'boolean'
                  ? val
                    ? <span className="crxpay-comparison__check" aria-label="included">✓</span>
                    : <span className="crxpay-comparison__cross" aria-label="not included">—</span>
                  : val}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
