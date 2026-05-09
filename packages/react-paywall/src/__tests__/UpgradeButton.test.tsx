import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Subscription, Offerings } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { UpgradeButton } from '../components/UpgradeButton.js';
import type { Transport } from '../transport/index.js';

function fakeSub(status: Subscription['status'] = 'expired'): Subscription {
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

function makeTransport(initial: Subscription, openCheckoutImpl?: () => Promise<void>): Transport {
  return {
    getSubscription: vi.fn().mockResolvedValue(initial),
    syncSubscription: vi.fn().mockResolvedValue(initial),
    getOfferings: vi.fn().mockResolvedValue({ current: null, all: {} } as Offerings),
    openCheckout: vi.fn(openCheckoutImpl ?? (async () => {})),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => { queueMicrotask(() => fn(initial)); return () => {}; },
    onPaid: vi.fn().mockReturnValue(() => {}),
  };
}

describe('<UpgradeButton>', () => {
  it('opens checkout when clicked, with the given priceId', async () => {
    const transport = makeTransport(fakeSub());
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <UpgradeButton priceId="price_pro_monthly">Go Pro</UpgradeButton>
      </CrxPayProvider>,
    );
    const btn = await screen.findByRole('button', { name: /go pro/i });
    await userEvent.click(btn);
    expect(transport.openCheckout).toHaveBeenCalledWith('price_pro_monthly');
  });

  it('hides itself when subscription is active (default)', async () => {
    const transport = makeTransport(fakeSub('active'));
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <UpgradeButton>Go Pro</UpgradeButton>
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Go Pro')).not.toBeInTheDocument());
  });

  it('still renders when active if hideWhenPaid={false}', async () => {
    const transport = makeTransport(fakeSub('active'));
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <UpgradeButton hideWhenPaid={false}>Go Pro</UpgradeButton>
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByText('Go Pro')).toBeInTheDocument());
  });

  it('surfaces the error inline + invokes onError', async () => {
    const onError = vi.fn();
    const transport = makeTransport(fakeSub(), async () => { throw new Error('Stripe down'); });
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <UpgradeButton onError={onError}>Go</UpgradeButton>
      </CrxPayProvider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /go/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Stripe down'));
    expect(onError).toHaveBeenCalled();
  });
});
