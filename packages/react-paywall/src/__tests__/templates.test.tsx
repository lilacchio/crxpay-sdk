import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { Subscription, Offerings } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { Paywall } from '../Paywall.js';
import { TEMPLATES } from '../templates/index.js';
import type { Transport } from '../transport/index.js';

function makeOfferings(): Offerings {
  return {
    current: {
      identifier: 'default',
      packages: [
        {
          id: 'monthly', type: 'monthly', identifier: '$rc_monthly',
          productId: 'p1', productName: 'Pro Monthly',
          price: { id: 'monthly', processorPriceId: 'price_1', currency: 'USD', amountCents: 999, interval: 'month', trialDays: 0, nickname: null },
        },
        {
          id: 'annual', type: 'annual', identifier: '$rc_annual',
          productId: 'p1', productName: 'Pro Annual',
          price: { id: 'annual', processorPriceId: 'price_2', currency: 'USD', amountCents: 7990, interval: 'year', trialDays: 0, nickname: null },
        },
        {
          id: 'lifetime', type: 'lifetime', identifier: '$rc_lifetime',
          productId: 'p1', productName: 'Pro Lifetime',
          price: { id: 'lifetime', processorPriceId: 'price_3', currency: 'USD', amountCents: 19900, interval: null, trialDays: 0, nickname: null },
        },
      ],
    },
    all: {},
  };
}

function fakeSub(): Subscription {
  return {
    status: 'expired', isActive: false, isInGracePeriod: false,
    currentPeriodEnd: null, renewsAt: null, graceUntil: null,
    cancelAtPeriodEnd: false, trialEnd: null, pausedAt: null,
    hasEntitlement: () => false, entitlements: [],
    _cachedAt: new Date(), _source: 'cache',
  };
}

function transportFor(): Transport {
  const sub = fakeSub();
  return {
    getSubscription: vi.fn().mockResolvedValue(sub),
    syncSubscription: vi.fn().mockResolvedValue(sub),
    getOfferings: vi.fn().mockResolvedValue(makeOfferings()),
    openCheckout: vi.fn().mockResolvedValue(undefined),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => { queueMicrotask(() => fn(sub)); return () => {}; },
    onPaid: vi.fn().mockReturnValue(() => {}),
  };
}

describe('templates', () => {
  it('all 8 templates build into valid PaywallConfig objects', () => {
    expect(TEMPLATES).toHaveLength(8);
    for (const t of TEMPLATES) {
      const cfg = t.build();
      expect(cfg.schemaVersion).toBe(1);
      expect(cfg.name.length).toBeGreaterThan(0);
      expect(cfg.templateId).toBe(t.meta.id);
      expect(cfg.blocks.length).toBeGreaterThan(0);
      // Every block needs a stable id for the editor to reorder reliably.
      const ids = cfg.blocks.map((b) => b.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  for (const t of TEMPLATES) {
    it(`renders <Paywall> with the "${t.meta.id}" template without crashing`, () => {
      const cfg = t.build();
      const { container } = render(
        <CrxPayProvider apiKey="x" transport={transportFor()}>
          <Paywall config={cfg} />
        </CrxPayProvider>,
      );
      // crxpay-paywall wrapper exists with the right surface attribute.
      const paywallEl = container.querySelector('.crxpay-paywall');
      expect(paywallEl).toBeTruthy();
      expect(paywallEl?.getAttribute('data-surface')).toBe(cfg.surface);
    });
  }
});
