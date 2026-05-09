import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Subscription, Offerings } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { ManageSubscriptionLink } from '../components/ManageSubscriptionLink.js';
import type { Transport } from '../transport/index.js';

function fakeSub(status: Subscription['status']): Subscription {
  return {
    status,
    isActive: status === 'active',
    isInGracePeriod: false,
    currentPeriodEnd: null, renewsAt: null, graceUntil: null,
    cancelAtPeriodEnd: false, trialEnd: null, pausedAt: null,
    hasEntitlement: () => false, entitlements: [],
    _cachedAt: new Date(), _source: 'cache',
  };
}

function transportFor(initial: Subscription): Transport {
  return {
    getSubscription: vi.fn().mockResolvedValue(initial),
    syncSubscription: vi.fn().mockResolvedValue(initial),
    getOfferings: vi.fn().mockResolvedValue({ current: null, all: {} } as Offerings),
    openCheckout: vi.fn().mockResolvedValue(undefined),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => { queueMicrotask(() => fn(initial)); return () => {}; },
    onPaid: vi.fn().mockReturnValue(() => {}),
  };
}

describe('<ManageSubscriptionLink>', () => {
  it('hides when no active subscription', async () => {
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub('expired'))}>
        <ManageSubscriptionLink />
      </CrxPayProvider>,
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders + opens portal when active', async () => {
    const transport = transportFor(fakeSub('active'));
    render(
      <CrxPayProvider apiKey="x" transport={transport}>
        <ManageSubscriptionLink />
      </CrxPayProvider>,
    );
    const link = await screen.findByRole('link', { name: /manage subscription/i });
    await userEvent.click(link);
    await waitFor(() => expect(transport.openBillingPortal).toHaveBeenCalled());
  });

  it('alwaysShow renders even when expired', async () => {
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub('expired'))}>
        <ManageSubscriptionLink alwaysShow>Billing</ManageSubscriptionLink>
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByRole('link')).toHaveTextContent('Billing'));
  });
});
