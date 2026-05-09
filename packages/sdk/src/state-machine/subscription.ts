/**
 * XState v5 subscription state machine.
 *
 * Enforces valid subscription state transitions. It is impossible to reach an
 * invalid state by construction — invalid events are simply ignored.
 *
 * States map directly to SubscriptionStatus from @crxpay/types.
 * The machine is driven by events received from the API (webhook-normalized).
 */
import { createMachine, createActor } from 'xstate';
import type { SubscriptionStatus } from '@crxpay/types';

// ─── Event types ──────────────────────────────────────────────────────────────

export type SubscriptionMachineEvent =
  | { type: 'TRIAL_STARTED' }         // new subscription with trial period
  | { type: 'SUBSCRIBED' }            // new subscription, no trial
  | { type: 'PAYMENT_SUCCEEDED' }     // trial converted or renewal paid
  | { type: 'PAYMENT_FAILED' }        // invoice payment failed → grace period
  | { type: 'PAYMENT_RECOVERED' }     // dunning succeeded, back to active
  | { type: 'CANCELLED' }             // developer/user cancelled, period not yet ended
  | { type: 'PERIOD_ENDED' }          // current period ended after cancellation
  | { type: 'PAUSED' }                // subscription paused (Stripe pause)
  | { type: 'RESUMED' }               // subscription resumed from pause
  | { type: 'EXPIRED' }               // subscription fully expired
  | { type: 'RESUBSCRIBED' }          // customer re-subscribed after expiry
  | { type: 'TRIAL_RESTARTED' }       // customer re-subscribed with new trial
  | { type: 'NETWORK_ERROR' }         // cannot determine state
  | { type: 'NETWORK_RESOLVED' };     // came back from unknown

// ─── Machine ─────────────────────────────────────────────────────────────────

export const subscriptionMachine = createMachine({
  id: 'subscription',
  initial: 'none' as SubscriptionStatus,

  states: {
    none: {
      on: {
        TRIAL_STARTED: { target: 'trialing' },
        SUBSCRIBED: { target: 'active' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    trialing: {
      on: {
        PAYMENT_SUCCEEDED: { target: 'active' },  // trial converted
        PAYMENT_FAILED: { target: 'past_due' },   // trial payment failed
        CANCELLED: { target: 'canceled' },
        EXPIRED: { target: 'expired' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    active: {
      on: {
        PAYMENT_FAILED: { target: 'past_due' },
        CANCELLED: { target: 'canceled' },
        PAUSED: { target: 'paused' },
        EXPIRED: { target: 'expired' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    past_due: {
      on: {
        PAYMENT_RECOVERED: { target: 'recovered' },
        CANCELLED: { target: 'canceled' },
        EXPIRED: { target: 'expired' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    // Transient state emitted when dunning succeeds. Consumers get a
    // 'recovered' event, then the machine settles back to 'active' on the
    // next sync.
    recovered: {
      on: {
        PAYMENT_SUCCEEDED: { target: 'active' },
        SUBSCRIBED: { target: 'active' },
        PAYMENT_FAILED: { target: 'past_due' },
        CANCELLED: { target: 'canceled' },
        EXPIRED: { target: 'expired' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    canceled: {
      on: {
        PERIOD_ENDED: { target: 'expired' },
        RESUBSCRIBED: { target: 'active' },
        TRIAL_RESTARTED: { target: 'trialing' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    paused: {
      on: {
        RESUMED: { target: 'active' },
        CANCELLED: { target: 'expired' },      // cancelled while paused → skip to expired
        EXPIRED: { target: 'expired' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    expired: {
      on: {
        TRIAL_RESTARTED: { target: 'trialing' },
        RESUBSCRIBED: { target: 'active' },
        NETWORK_ERROR: { target: 'unknown' },
      },
    },

    unknown: {
      // Temporary state when network is down and cache is missing.
      // Resolves as soon as we get a good API response.
      on: {
        NETWORK_RESOLVED: { target: 'none' },
        TRIAL_STARTED: { target: 'trialing' },
        SUBSCRIBED: { target: 'active' },
        RESUBSCRIBED: { target: 'active' },
        TRIAL_RESTARTED: { target: 'trialing' },
      },
    },
  },
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Create a fresh actor for the subscription machine.
 * Call actor.start() before sending events.
 */
export function createSubscriptionActor() {
  return createActor(subscriptionMachine);
}

/**
 * Map an API subscription status string directly to the machine state.
 * Used to sync the FSM when we get a fresh status from the server
 * (bypasses event-driven transitions for initial load / cache restore).
 */
export function statusToMachineState(status: SubscriptionStatus): string {
  // Direct 1:1 mapping — status strings match state names by design
  const valid = new Set([
    'none', 'trialing', 'active', 'past_due',
    'canceled', 'recovered', 'paused', 'expired', 'unknown',
  ]);
  return valid.has(status) ? status : 'unknown';
}

/**
 * Derive the correct FSM event to fire when transitioning from one
 * subscription status to another (based on a fresh API response).
 * Returns null if the current state already matches the target.
 */
export function statusToEvent(
  from: SubscriptionStatus,
  to: SubscriptionStatus
): SubscriptionMachineEvent | null {
  if (from === to) return null;

  // Map (from → to) pairs to events
  const key = `${from}→${to}`;
  const transitions: Record<string, SubscriptionMachineEvent> = {
    'none→trialing':                  { type: 'TRIAL_STARTED' },
    'none→active':                    { type: 'SUBSCRIBED' },
    'trialing→active':                { type: 'PAYMENT_SUCCEEDED' },
    'trialing→past_due':              { type: 'PAYMENT_FAILED' },
    'trialing→canceled':              { type: 'CANCELLED' },
    'trialing→expired':               { type: 'EXPIRED' },
    'active→past_due':                { type: 'PAYMENT_FAILED' },
    'active→canceled':                { type: 'CANCELLED' },
    'active→paused':                  { type: 'PAUSED' },
    'active→expired':                 { type: 'EXPIRED' },
    'past_due→recovered':             { type: 'PAYMENT_RECOVERED' },
    'past_due→active':                { type: 'PAYMENT_RECOVERED' },
    'past_due→canceled':              { type: 'CANCELLED' },
    'past_due→expired':               { type: 'EXPIRED' },
    'recovered→active':               { type: 'PAYMENT_SUCCEEDED' },
    'canceled→expired':               { type: 'PERIOD_ENDED' },
    'canceled→active':                { type: 'RESUBSCRIBED' },
    'canceled→trialing':              { type: 'TRIAL_RESTARTED' },
    'paused→active':                  { type: 'RESUMED' },
    'paused→expired':                 { type: 'CANCELLED' },
    'expired→active':                 { type: 'RESUBSCRIBED' },
    'expired→trialing':               { type: 'TRIAL_RESTARTED' },
    'unknown→none':                   { type: 'NETWORK_RESOLVED' },
    'unknown→active':                 { type: 'SUBSCRIBED' },
    'unknown→trialing':               { type: 'TRIAL_STARTED' },
  };

  return transitions[key] ?? null;
}
