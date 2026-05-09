import type { Subscription, SubscriptionStatus } from '@crxpay/types';

export type CrxPayMessage =
  // Core subscription
  | { type: 'CRXPAY_GET_SUBSCRIPTION' }
  | { type: 'CRXPAY_SYNC_SUBSCRIPTION' }   // force network refresh, bypass cache
  // Identity
  | { type: 'CRXPAY_IDENTIFY'; email?: string; externalUserId?: string }
  | { type: 'CRXPAY_SET_ATTRIBUTES'; attributes: Record<string, string> }
  | { type: 'CRXPAY_LOGOUT' }
  // Payments
  | { type: 'CRXPAY_GET_OFFERINGS' }
  | { type: 'CRXPAY_OPEN_CHECKOUT'; priceId?: string; offeringIdentifier?: string; coupon?: string }
  | { type: 'CRXPAY_PURCHASE'; priceId: string }
  | { type: 'CRXPAY_OPEN_PORTAL' }
  | { type: 'CRXPAY_OPEN_TRIAL' }
  | { type: 'CRXPAY_OPEN_LOGIN' }
  | { type: 'CRXPAY_SHOW_PAYWALL'; plan?: string; coupon?: string }
  | { type: 'CRXPAY_PREVIEW_PLAN_CHANGE'; newPriceId: string }
  | { type: 'CRXPAY_CHANGE_PLAN'; newPriceId: string }
  | { type: 'CRXPAY_SHOW_UPSELL'; afterSku: string }
  // License keys
  | { type: 'CRXPAY_ACTIVATE_KEY'; key: string; deviceFingerprint?: string }
  | { type: 'CRXPAY_DEACTIVATE_KEY'; key: string }
  // Experiments (Phase EX-X1)
  | { type: 'CRXPAY_GET_VARIANT'; experimentKey: string };

/**
 * Broadcast events — fired by the background context via chrome.runtime.sendMessage
 * so content scripts and popups can react to subscription transitions without
 * polling. Register via CrxPay.on(event, cb).
 */
export type CrxPayEvent =
  | { type: 'CRXPAY_EVENT_PAID'; subscription: Subscription }
  | { type: 'CRXPAY_EVENT_TRANSITION'; from: SubscriptionStatus; to: SubscriptionStatus; subscription: Subscription };

/** Narrow runtime check to avoid tripping message listeners unrelated to crxpay. */
export function isCrxPayEvent(msg: unknown): msg is CrxPayEvent {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    'type' in msg &&
    typeof (msg as { type: unknown }).type === 'string' &&
    (msg as { type: string }).type.startsWith('CRXPAY_EVENT_')
  );
}
