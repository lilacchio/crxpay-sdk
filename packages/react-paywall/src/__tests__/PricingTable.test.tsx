import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Offerings, Subscription } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { PricingTable } from '../components/PricingTable.js';
import type { Transport } from '../transport/index.js';

function fakeSub(): Subscription {
  return {
    status: 'expired', isActive: false, isInGracePeriod: false,
    currentPeriodEnd: null, renewsAt: null, graceUntil: null,
    cancelAtPeriodEnd: false, trialEnd: null, pausedAt: null,
    hasEntitlement: () => false, entitlements: [],
    _cachedAt: new Date(), _source: 'cache',
  };
}

function pkg(over: Partial<{ id: string; productName: string; nickname: string | null; amountCents: number; interval: 'month' | 'year' | null; trialDays: number }>) {
  return {
    id: over.id ?? 'pkg_x',
    type: 'monthly' as const,
    identifier: '$rc_monthly',
    productId: 'prod_x',
    productName: over.productName ?? 'Pro',
    price: {
      id: over.id ?? 'pkg_x',
      processorPriceId: 'price_stripe',
      currency: 'USD',
      amountCents: over.amountCents ?? 999,
      interval: over.interval === undefined ? 'month' : over.interval,
      trialDays: over.trialDays ?? 0,
      nickname: over.nickname ?? null,
    },
  };
}

function transportWith(offerings: Offerings): Transport {
  const sub = fakeSub();
  return {
    getSubscription: vi.fn().mockResolvedValue(sub),
    syncSubscription: vi.fn().mockResolvedValue(sub),
    getOfferings: vi.fn().mockResolvedValue(offerings),
    openCheckout: vi.fn().mockResolvedValue(undefined),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => { queueMicrotask(() => fn(sub)); return () => {}; },
    onPaid: vi.fn().mockReturnValue(() => {}),
  };
}

describe('<PricingTable>', () => {
  it('renders empty state when no packages', async () => {
    render(
      <CrxPayProvider apiKey="x" transport={transportWith({ current: null, all: {} })}>
        <PricingTable />
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByText(/No plans available/i)).toBeInTheDocument());
  });

  it('renders one card per package and computes yearly savings', async () => {
    const monthly = pkg({ id: 'm1', productName: 'Pro Monthly', amountCents: 999, interval: 'month' });
    const yearly = pkg({ id: 'y1', productName: 'Pro Annual', amountCents: 7990, interval: 'year' });
    const offerings: Offerings = {
      current: { identifier: 'default', packages: [monthly, yearly] },
      all: { default: { identifier: 'default', packages: [monthly, yearly] } },
    };
    render(
      <CrxPayProvider apiKey="x" transport={transportWith(offerings)}>
        <PricingTable />
      </CrxPayProvider>,
    );
    await screen.findByText('Pro Monthly');
    expect(screen.getByText('Pro Annual')).toBeInTheDocument();
    // 7990/12 ≈ 666 vs 999 monthly => ~33% savings
    expect(screen.getByText(/Save 3[23]% vs monthly/)).toBeInTheDocument();
    // Yearly is the recommended → "Best value" badge present
    expect(screen.getByText('Best value')).toBeInTheDocument();
  });

  it('clicking a card invokes openCheckout with the package id', async () => {
    const monthly = pkg({ id: 'm1', productName: 'Pro Monthly' });
    const offerings: Offerings = {
      current: { identifier: 'default', packages: [monthly] },
      all: { default: { identifier: 'default', packages: [monthly] } },
    };
    const transport = transportWith(offerings);
    render(
      <CrxPayProvider apiKey="x" transport={transport}>
        <PricingTable />
      </CrxPayProvider>,
    );
    const btn = await screen.findByRole('button', { name: /choose plan/i });
    await userEvent.click(btn);
    expect(transport.openCheckout).toHaveBeenCalledWith('m1');
  });

  it('prefers nickname over productName for the label', async () => {
    const p = pkg({ id: 'm1', productName: 'Pro Monthly', nickname: 'Starter' });
    const offerings: Offerings = {
      current: { identifier: 'default', packages: [p] },
      all: { default: { identifier: 'default', packages: [p] } },
    };
    render(
      <CrxPayProvider apiKey="x" transport={transportWith(offerings)}>
        <PricingTable />
      </CrxPayProvider>,
    );
    await screen.findByText('Starter');
    expect(screen.queryByText('Pro Monthly')).not.toBeInTheDocument();
  });
});
