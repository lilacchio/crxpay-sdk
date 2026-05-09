import { describe, it, expect } from 'vitest';
import {
  createSubscriptionActor,
  statusToEvent,
  statusToMachineState,
  type SubscriptionMachineEvent,
} from '../state-machine/subscription.js';
import type { SubscriptionStatus } from '@crxpay/types';

function actorAt(initial: SubscriptionStatus) {
  const actor = createSubscriptionActor();
  actor.start();
  // Drive actor to target state via the canonical event path
  const events: Record<string, SubscriptionMachineEvent[]> = {
    none:                [],
    trialing:            [{ type: 'TRIAL_STARTED' }],
    active:              [{ type: 'SUBSCRIBED' }],
    past_due:            [{ type: 'SUBSCRIBED' }, { type: 'PAYMENT_FAILED' }],
    canceled: [{ type: 'SUBSCRIBED' }, { type: 'CANCELLED' }],
    paused:              [{ type: 'SUBSCRIBED' }, { type: 'PAUSED' }],
    expired:             [{ type: 'SUBSCRIBED' }, { type: 'CANCELLED' }, { type: 'PERIOD_ENDED' }],
    unknown:             [{ type: 'NETWORK_ERROR' }],
  };
  for (const e of events[initial] ?? []) actor.send(e);
  return actor;
}

describe('Subscription State Machine', () => {
  describe('initial state', () => {
    it('starts in none', () => {
      const actor = createSubscriptionActor();
      actor.start();
      expect(actor.getSnapshot().value).toBe('none');
    });
  });

  describe('from none', () => {
    it('TRIAL_STARTED → trialing', () => {
      const actor = actorAt('none');
      actor.send({ type: 'TRIAL_STARTED' });
      expect(actor.getSnapshot().value).toBe('trialing');
    });

    it('SUBSCRIBED → active', () => {
      const actor = actorAt('none');
      actor.send({ type: 'SUBSCRIBED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('NETWORK_ERROR → unknown', () => {
      const actor = actorAt('none');
      actor.send({ type: 'NETWORK_ERROR' });
      expect(actor.getSnapshot().value).toBe('unknown');
    });

    it('ignores irrelevant events', () => {
      const actor = actorAt('none');
      actor.send({ type: 'PAYMENT_FAILED' });
      actor.send({ type: 'CANCELLED' });
      actor.send({ type: 'RESUMED' });
      expect(actor.getSnapshot().value).toBe('none');
    });
  });

  describe('from trialing', () => {
    it('PAYMENT_SUCCEEDED → active (trial converted)', () => {
      const actor = actorAt('trialing');
      actor.send({ type: 'PAYMENT_SUCCEEDED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('PAYMENT_FAILED → past_due', () => {
      const actor = actorAt('trialing');
      actor.send({ type: 'PAYMENT_FAILED' });
      expect(actor.getSnapshot().value).toBe('past_due');
    });

    it('CANCELLED → canceled', () => {
      const actor = actorAt('trialing');
      actor.send({ type: 'CANCELLED' });
      expect(actor.getSnapshot().value).toBe('canceled');
    });

    it('EXPIRED → expired', () => {
      const actor = actorAt('trialing');
      actor.send({ type: 'EXPIRED' });
      expect(actor.getSnapshot().value).toBe('expired');
    });
  });

  describe('from active', () => {
    it('PAYMENT_FAILED → past_due', () => {
      const actor = actorAt('active');
      actor.send({ type: 'PAYMENT_FAILED' });
      expect(actor.getSnapshot().value).toBe('past_due');
    });

    it('CANCELLED → canceled', () => {
      const actor = actorAt('active');
      actor.send({ type: 'CANCELLED' });
      expect(actor.getSnapshot().value).toBe('canceled');
    });

    it('PAUSED → paused', () => {
      const actor = actorAt('active');
      actor.send({ type: 'PAUSED' });
      expect(actor.getSnapshot().value).toBe('paused');
    });

    it('EXPIRED → expired', () => {
      const actor = actorAt('active');
      actor.send({ type: 'EXPIRED' });
      expect(actor.getSnapshot().value).toBe('expired');
    });

    it('ignores RESUMED (not paused yet)', () => {
      const actor = actorAt('active');
      actor.send({ type: 'RESUMED' });
      expect(actor.getSnapshot().value).toBe('active');
    });
  });

  describe('from past_due', () => {
    it('PAYMENT_RECOVERED → recovered (transient) → active', () => {
      const actor = actorAt('past_due');
      actor.send({ type: 'PAYMENT_RECOVERED' });
      expect(actor.getSnapshot().value).toBe('recovered');
      actor.send({ type: 'PAYMENT_SUCCEEDED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('CANCELLED → canceled (cancel during grace period)', () => {
      const actor = actorAt('past_due');
      actor.send({ type: 'CANCELLED' });
      expect(actor.getSnapshot().value).toBe('canceled');
    });

    it('EXPIRED → expired (grace period exhausted)', () => {
      const actor = actorAt('past_due');
      actor.send({ type: 'EXPIRED' });
      expect(actor.getSnapshot().value).toBe('expired');
    });
  });

  describe('from canceled', () => {
    it('PERIOD_ENDED → expired', () => {
      const actor = actorAt('canceled');
      actor.send({ type: 'PERIOD_ENDED' });
      expect(actor.getSnapshot().value).toBe('expired');
    });

    it('RESUBSCRIBED → active', () => {
      const actor = actorAt('canceled');
      actor.send({ type: 'RESUBSCRIBED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('TRIAL_RESTARTED → trialing', () => {
      const actor = actorAt('canceled');
      actor.send({ type: 'TRIAL_RESTARTED' });
      expect(actor.getSnapshot().value).toBe('trialing');
    });
  });

  describe('from paused', () => {
    it('RESUMED → active', () => {
      const actor = actorAt('paused');
      actor.send({ type: 'RESUMED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('CANCELLED → expired (skip canceled when paused)', () => {
      const actor = actorAt('paused');
      actor.send({ type: 'CANCELLED' });
      expect(actor.getSnapshot().value).toBe('expired');
    });
  });

  describe('from expired', () => {
    it('RESUBSCRIBED → active', () => {
      const actor = actorAt('expired');
      actor.send({ type: 'RESUBSCRIBED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('TRIAL_RESTARTED → trialing', () => {
      const actor = actorAt('expired');
      actor.send({ type: 'TRIAL_RESTARTED' });
      expect(actor.getSnapshot().value).toBe('trialing');
    });

    it('ignores PAYMENT_FAILED (no subscription to fail)', () => {
      const actor = actorAt('expired');
      actor.send({ type: 'PAYMENT_FAILED' });
      expect(actor.getSnapshot().value).toBe('expired');
    });
  });

  describe('from unknown', () => {
    it('NETWORK_RESOLVED → none', () => {
      const actor = actorAt('unknown');
      actor.send({ type: 'NETWORK_RESOLVED' });
      expect(actor.getSnapshot().value).toBe('none');
    });

    it('SUBSCRIBED → active (recovered with active subscription)', () => {
      const actor = actorAt('unknown');
      actor.send({ type: 'SUBSCRIBED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('TRIAL_STARTED → trialing', () => {
      const actor = actorAt('unknown');
      actor.send({ type: 'TRIAL_STARTED' });
      expect(actor.getSnapshot().value).toBe('trialing');
    });
  });

  describe('full lifecycle paths', () => {
    it('none → trialing → active → cancelled → expired → resubscribed → active', () => {
      const actor = createSubscriptionActor();
      actor.start();
      actor.send({ type: 'TRIAL_STARTED' });
      expect(actor.getSnapshot().value).toBe('trialing');
      actor.send({ type: 'PAYMENT_SUCCEEDED' });
      expect(actor.getSnapshot().value).toBe('active');
      actor.send({ type: 'CANCELLED' });
      expect(actor.getSnapshot().value).toBe('canceled');
      actor.send({ type: 'PERIOD_ENDED' });
      expect(actor.getSnapshot().value).toBe('expired');
      actor.send({ type: 'RESUBSCRIBED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('active → payment_failed → recovered → paused → resumed', () => {
      const actor = createSubscriptionActor();
      actor.start();
      actor.send({ type: 'SUBSCRIBED' });
      actor.send({ type: 'PAYMENT_FAILED' });
      expect(actor.getSnapshot().value).toBe('past_due');
      actor.send({ type: 'PAYMENT_RECOVERED' });
      expect(actor.getSnapshot().value).toBe('recovered');
      actor.send({ type: 'PAYMENT_SUCCEEDED' });
      expect(actor.getSnapshot().value).toBe('active');
      actor.send({ type: 'PAUSED' });
      expect(actor.getSnapshot().value).toBe('paused');
      actor.send({ type: 'RESUMED' });
      expect(actor.getSnapshot().value).toBe('active');
    });

    it('network goes down and comes back', () => {
      const actor = createSubscriptionActor();
      actor.start();
      actor.send({ type: 'SUBSCRIBED' });
      actor.send({ type: 'NETWORK_ERROR' });
      expect(actor.getSnapshot().value).toBe('unknown');
      actor.send({ type: 'SUBSCRIBED' }); // recovered with active sub
      expect(actor.getSnapshot().value).toBe('active');
    });
  });

  describe('statusToEvent', () => {
    it('returns null when status unchanged', () => {
      expect(statusToEvent('active', 'active')).toBeNull();
    });

    it('maps active → past_due', () => {
      expect(statusToEvent('active', 'past_due')).toEqual({ type: 'PAYMENT_FAILED' });
    });

    it('maps past_due → recovered', () => {
      expect(statusToEvent('past_due', 'recovered')).toEqual({ type: 'PAYMENT_RECOVERED' });
    });

    it('maps past_due → active', () => {
      expect(statusToEvent('past_due', 'active')).toEqual({ type: 'PAYMENT_RECOVERED' });
    });

    it('maps none → trialing', () => {
      expect(statusToEvent('none', 'trialing')).toEqual({ type: 'TRIAL_STARTED' });
    });

    it('returns null for unmapped transitions', () => {
      // e.g. going from expired directly to past_due is not a valid direct path
      expect(statusToEvent('expired', 'past_due')).toBeNull();
    });
  });

  describe('statusToMachineState', () => {
    it('maps all valid statuses', () => {
      const statuses: SubscriptionStatus[] = [
        'none', 'trialing', 'active', 'past_due',
        'canceled', 'recovered', 'paused', 'expired', 'unknown',
      ];
      for (const s of statuses) {
        expect(statusToMachineState(s)).toBe(s);
      }
    });

    it('falls back to unknown for invalid strings', () => {
      expect(statusToMachineState('garbage' as SubscriptionStatus)).toBe('unknown');
    });
  });
});
