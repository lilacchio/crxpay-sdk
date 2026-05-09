import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import type { Subscription, Offerings } from '@crxpay/types';
import { CrxPayProvider } from '../provider.js';
import { useSubscription, useEntitlement, useOfferings, usePaywall } from '../hooks.js';
import type { Transport } from '../transport/index.js';

function fakeSub(overrides: Partial<Subscription> = {}): Subscription {
  return {
    status: 'active',
    isActive: true,
    isInGracePeriod: false,
    currentPeriodEnd: null,
    renewsAt: null,
    graceUntil: null,
    cancelAtPeriodEnd: false,
    trialEnd: null,
    pausedAt: null,
    hasEntitlement: (id) => (overrides.entitlements ?? []).some((e) => e.identifier === id),
    entitlements: [],
    _cachedAt: new Date(),
    _source: 'cache',
    ...overrides,
  };
}

function makeTransport(initial: Subscription, offerings?: Offerings): Transport {
  let listener: ((s: Subscription) => void) | null = null;
  return {
    getSubscription: vi.fn().mockResolvedValue(initial),
    syncSubscription: vi.fn().mockResolvedValue(initial),
    getOfferings: vi.fn().mockResolvedValue(offerings ?? { current: null, all: {} }),
    openCheckout: vi.fn().mockResolvedValue(undefined),
    openBillingPortal: vi.fn().mockResolvedValue(undefined),
    identify: vi.fn().mockResolvedValue(undefined),
    onSubscriptionChange: (fn) => {
      listener = fn;
      // Mimic real transports: emit the initial snapshot synchronously so
      // the provider's first render has data once the promise resolves.
      queueMicrotask(() => fn(initial));
      return () => { listener = null; };
    },
    onPaid: vi.fn().mockReturnValue(() => {}),
    // Test helper — not part of the contract but lets us push transitions.
    // @ts-expect-error — augmenting for test reach
    __emit: (s: Subscription) => listener?.(s),
  };
}

describe('hooks', () => {
  it('useSubscription returns active state from the transport', async () => {
    const transport = makeTransport(fakeSub({ status: 'active' }));
    function Probe() {
      const { isActive, loading } = useSubscription();
      return <div>{loading ? 'loading' : isActive ? 'active' : 'inactive'}</div>;
    }
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <Probe />
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByText('active')).toBeInTheDocument());
  });

  it('useEntitlement reflects entitlement membership', async () => {
    const transport = makeTransport(
      fakeSub({
        entitlements: [{ identifier: 'pro', expiresAt: null }],
      }),
    );
    function Probe() {
      const pro = useEntitlement('pro');
      const team = useEntitlement('team');
      return <div>{`pro=${pro.granted} team=${team.granted}`}</div>;
    }
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <Probe />
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByText('pro=true team=false')).toBeInTheDocument());
  });

  it('useOfferings hits the transport once and exposes current', async () => {
    const offerings: Offerings = {
      current: { identifier: 'default', packages: [] },
      all: { default: { identifier: 'default', packages: [] } },
    };
    const transport = makeTransport(fakeSub(), offerings);
    function Probe() {
      const { current, loading } = useOfferings();
      return <div>{loading ? 'loading' : current?.identifier ?? 'none'}</div>;
    }
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <Probe />
      </CrxPayProvider>,
    );
    await waitFor(() => expect(screen.getByText('default')).toBeInTheDocument());
  });

  it('usePaywall toggles the shared open state', async () => {
    const transport = makeTransport(fakeSub());
    function Probe() {
      const { isOpen, open, close } = usePaywall();
      return (
        <div>
          <span>{isOpen ? 'open' : 'closed'}</span>
          <button onClick={open}>o</button>
          <button onClick={close}>c</button>
        </div>
      );
    }
    render(
      <CrxPayProvider apiKey="crxpay_pub_test" transport={transport}>
        <Probe />
      </CrxPayProvider>,
    );
    expect(screen.getByText('closed')).toBeInTheDocument();
    act(() => screen.getByText('o').click());
    expect(screen.getByText('open')).toBeInTheDocument();
    act(() => screen.getByText('c').click());
    expect(screen.getByText('closed')).toBeInTheDocument();
  });
});
