export interface Entitlement {
  identifier: string; // e.g. 'pro', 'ai_features'
  expiresAt: Date | null;
}
