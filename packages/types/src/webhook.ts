import type { SubscriptionEvent } from './subscription.js';

export interface WebhookPayload {
  id: string;
  type: SubscriptionEvent;
  extensionId: string;
  customerId: string;
  subscription: {
    id: string;
    status: string;
    processorSubscriptionId: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
    trialEnd: string | null;
  };
  timestamp: string;
}
