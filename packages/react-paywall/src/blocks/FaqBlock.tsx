/**
 * FAQ block — accordion with framer-motion height animation.
 * First item starts open; rest closed. State is per-component instance, so
 * mounting two FAQ blocks in the same paywall works without interference.
 */
import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { FaqBlock as FaqBlockConfig } from '@crxpay/types';

export function FaqBlock({ block }: { block: FaqBlockConfig }) {
  return (
    <section className="crxpay-faq">
      {block.title && <h2 className="crxpay-faq__title">{block.title}</h2>}
      <ul className="crxpay-faq__list">
        {block.items.map((item, i) => (
          <FaqItem key={i} q={item.q} a={item.a} initialOpen={i === 0} />
        ))}
      </ul>
    </section>
  );
}

function FaqItem({ q, a, initialOpen }: { q: string; a: string; initialOpen: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <li className="crxpay-faq__item">
      <button
        type="button"
        className="crxpay-faq__trigger"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{q}</span>
        <span className="crxpay-faq__plus" aria-hidden>{open ? '−' : '+'}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div className="crxpay-faq__answer">{a}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
