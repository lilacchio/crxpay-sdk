/**
 * @crxpay/react-paywall — drop-in React UI for crxpay subscriptions.
 *
 * Public surface (Phase 1):
 *   - <CrxPayProvider> — root context wrapper
 *   - useCrxPay / useSubscription / useEntitlement / useOfferings / usePaywall
 *   - resolveTheme / DEFAULT_THEME — theme tokens
 *   - createExtensionTransport / createWebTransport — for advanced wiring
 *
 * Components (PaywallModal, PricingTable, EntitlementGate, TrialBadge,
 * UpgradeButton, ManageSubscriptionLink) ship in Phase 2.
 *
 * Don't forget to import the stylesheet once at your app entry:
 *   import '@crxpay/react-paywall/styles.css';
 */
export { CrxPayProvider, CrxPayContext } from './provider.js';
export type { CrxPayProviderProps, CrxPayContextValue } from './provider.js';

export {
  useCrxPay,
  useSubscription,
  useEntitlement,
  useOfferings,
  usePaywall,
} from './hooks.js';
export type {
  UseSubscriptionResult,
  UseEntitlementResult,
  UseOfferingsResult,
  UsePaywallResult,
} from './hooks.js';

export {
  DEFAULT_THEME,
  resolveTheme,
  themeToCssVars,
} from './theme.js';
export type { BrandTheme } from './theme.js';

export {
  createExtensionTransport,
  createWebTransport,
  detectContext,
} from './transport/index.js';
export type { Transport, TransportContext } from './transport/index.js';

// ─── Components ──────────────────────────────────────────────────────────────
export { UpgradeButton } from './components/UpgradeButton.js';
export type { UpgradeButtonProps } from './components/UpgradeButton.js';
export { TrialBadge } from './components/TrialBadge.js';
export type { TrialBadgeProps } from './components/TrialBadge.js';
export { PricingTable } from './components/PricingTable.js';
export type { PricingTableProps } from './components/PricingTable.js';
export { PaywallModal } from './components/PaywallModal.js';
export type { PaywallModalProps } from './components/PaywallModal.js';
export { ManageSubscriptionLink } from './components/ManageSubscriptionLink.js';
export type { ManageSubscriptionLinkProps } from './components/ManageSubscriptionLink.js';
export { EntitlementGate } from './components/EntitlementGate.js';
export type { EntitlementGateProps } from './components/EntitlementGate.js';

// ─── Paywall renderer + blocks (Phase 8) ─────────────────────────────────────
export { Paywall } from './Paywall.js';
export type { PaywallProps } from './Paywall.js';
export {
  HeroBlock, PlansBlock, FeaturesBlock, TestimonialsBlock, FaqBlock,
  ComparisonBlock, TrustBlock, CtaBlock, CosmeticGridBlock,
} from './blocks/index.js';

// ─── Templates ───────────────────────────────────────────────────────────────
export { TEMPLATES, TEMPLATES_BY_ID, getTemplate } from './templates/index.js';
export type { Template, TemplateMeta } from './templates/index.js';
