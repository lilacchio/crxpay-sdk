import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Subscription, Offerings } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { PaywallModal } from '../components/PaywallModal.js';
import { usePaywall } from '../hooks.js';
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

function transportFor(initial: Subscription): Transport & { __push?: (s: Subscription) => void } {
  let listener: ((s: Subscription) => void) | null = null;
  const t: Transport & { __push?: (s: Subscription) => void } = {
    getSubscription: vi.fn().mockResolvedValue(initial),
    syncSubscription: vi.fn().mockResolvedValue(initial),
    getOfferings: vi.fn().mockResolvedValue({ current: null, all: {} } as Offerings),
    openCheckout: vi.fn().mockResolvedValue(undefined),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => { listener = fn; queueMicrotask(() => fn(initial)); return () => { listener = null; }; },
    onPaid: vi.fn().mockReturnValue(() => {}),
  };
  t.__push = (s) => listener?.(s);
  return t;
}

function Trigger() {
  const { open } = usePaywall();
  return <button onClick={open}>open paywall</button>;
}

describe('<PaywallModal>', () => {
  it('opens and closes via the usePaywall hook', async () => {
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub())}>
        <Trigger />
        <PaywallModal />
      </CrxPayProvider>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('open paywall'));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    await userEvent.click(screen.getByLabelText('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Esc closes the dialog', async () => {
    render(
      <CrxPayProvider apiKey="x" transport={transportFor(fakeSub())}>
        <Trigger />
        <PaywallModal />
      </CrxPayProvider>,
    );
    await userEvent.click(screen.getByText('open paywall'));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('auto-closes once subscription becomes active', async () => {
    const transport = transportFor(fakeSub('expired'));
    render(
      <CrxPayProvider apiKey="x" transport={transport}>
        <Trigger />
        <PaywallModal />
      </CrxPayProvider>,
    );
    await userEvent.click(screen.getByText('open paywall'));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    act(() => transport.__push?.(fakeSub('active')));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keepOpenAfterPurchase keeps the dialog open after paid', async () => {
    const transport = transportFor(fakeSub('expired'));
    render(
      <CrxPayProvider apiKey="x" transport={transport}>
        <Trigger />
        <PaywallModal keepOpenAfterPurchase />
      </CrxPayProvider>,
    );
    await userEvent.click(screen.getByText('open paywall'));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    act(() => transport.__push?.(fakeSub('active')));
    // Give effects a chance to run; dialog should still be open.
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
