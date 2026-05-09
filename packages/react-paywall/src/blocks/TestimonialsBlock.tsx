/**
 * Testimonials block — quote / grid / carousel layouts.
 *
 * Carousel and grid render the same card markup; only the wrapper differs.
 * The carousel layout is a CSS scroll-snap container — no JS needed for the
 * common case. (We can swap to embla-carousel if a real auto-rotate becomes
 * a v2 ask.)
 */
import type { TestimonialsBlock as TestimonialsBlockConfig } from '@crxpay/types';

interface Quote {
  body: string;
  author: string;
  role?: string;
  avatarUrl?: string;
}

function Card({ quote }: { quote: Quote }) {
  const initial = quote.author.trim().slice(0, 1).toUpperCase();
  return (
    <article className="crxpay-testimonial-card">
      <p className="crxpay-testimonial-card__quote">&ldquo;{quote.body}&rdquo;</p>
      <div className="crxpay-testimonial-card__author">
        {quote.avatarUrl ? (
          <img className="crxpay-testimonial-card__avatar" src={quote.avatarUrl} alt="" aria-hidden />
        ) : (
          <span className="crxpay-testimonial-card__avatar-fallback" aria-hidden>{initial}</span>
        )}
        <div className="crxpay-testimonial-card__meta">
          <div className="crxpay-testimonial-card__name">{quote.author}</div>
          {quote.role && <div className="crxpay-testimonial-card__role">{quote.role}</div>}
        </div>
      </div>
    </article>
  );
}

export function TestimonialsBlock({ block }: { block: TestimonialsBlockConfig }) {
  if (block.quotes.length === 0) return null;
  if (block.layout === 'quote') {
    return (
      <section className="crxpay-testimonials">
        {block.title && <h2 className="crxpay-testimonials__title">{block.title}</h2>}
        <Card quote={block.quotes[0]} />
      </section>
    );
  }
  if (block.layout === 'carousel') {
    return (
      <section className="crxpay-testimonials">
        {block.title && <h2 className="crxpay-testimonials__title">{block.title}</h2>}
        <div
          style={{
            display: 'flex',
            gap: 12,
            overflowX: 'auto',
            scrollSnapType: 'x mandatory',
            paddingBottom: 6,
          }}
        >
          {block.quotes.map((q, i) => (
            <div key={i} style={{ flex: '0 0 70%', minWidth: 220, scrollSnapAlign: 'start' }}>
              <Card quote={q} />
            </div>
          ))}
        </div>
      </section>
    );
  }
  // grid
  return (
    <section className="crxpay-testimonials">
      {block.title && <h2 className="crxpay-testimonials__title">{block.title}</h2>}
      <div className="crxpay-testimonials__grid">
        {block.quotes.map((q, i) => (
          <Card key={i} quote={q} />
        ))}
      </div>
    </section>
  );
}
