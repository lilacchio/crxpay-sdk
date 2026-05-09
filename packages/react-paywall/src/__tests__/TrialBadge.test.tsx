import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { Subscription, Offerings } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { TrialBadge } from '../components/TrialBadge.js';
import type { Transport } from '../transport/index.js';

function fakeSub(overrides: Partial<Subscription>): Subscription {
  return {
    status: 'expired',
    isActive: false, isInGracePeriod: false,
    currentPeriodEnd: null, renewsAt: null, graceUntil: null,
    cancelAtPeriodEnd: false, trialEnd: null, pausedAt: null,
    hasEntitlement: () => false, entitlements: [],
    _cachedAt: new Date(), _source: 'cache',
    ...overrides,
  };
}

function transportFor(sub: Subscription): Transport {
  return {
    getSubscription: vi.fn().mockResolvedValue(sub),
    syncSubscription: vi.fn().mockResolvedValue(sub),
    getOfferings: vi.fn().mockResolvedValue({ current: null, all: {} } as Offerings),
    openCheckout: vi.fn().mockResolvedValue(undefined),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => { queueMicrotask(() => fn(sub)); return () => {}; },
    onPaid: vi.fn().mockReturnValue(() => {}),
  };
}

describe('<TrialBadge>', () => {
  it('renders nothing when not trialing', async () => {
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub({ status: 'active' }))}>
        <TrialBadge />
      </CrxPayProvider>,
    );
    // Nothing to wait for — assert absence after first paint.
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders "X days left" when trialing', async () => {
    const trialEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub({ status: 'trialing', trialEnd }))}>
        <TrialBadge />
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/7 days left/));
  });

  it('switches to warning state at or below threshold', async () => {
    const trialEnd = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub({ status: 'trialing', trialEnd }))}>
        <TrialBadge warningThresholdDays={3} />
      </CrxPayProvider>,
    );
    const badge = await screen.findByRole('status');
    expect(badge).toHaveAttribute('data-warning', 'true');
  });

  it('hides when 0 days left unless showWhenEnded', async () => {
    const trialEnd = new Date(Date.now() - 1000);
    const { rerender } = render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub({ status: 'trialing', trialEnd }))}>
        <TrialBadge />
      </CrxPayProvider>,
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    rerender(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub({ status: 'trialing', trialEnd }))}>
        <TrialBadge showWhenEnded />
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Trial ends today/));
  });
});
