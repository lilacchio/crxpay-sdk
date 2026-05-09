/**
 * @crxpay/sdk — Subscription management for Chrome extensions
 *
 * Main entry point for popup / options / sidepanel context.
 * Import from '@crxpay/sdk/background' in service workers.
 * Import from '@crxpay/sdk/content' in content scripts.
 */
export { CrxPay } from './contexts/ui.js';
export type { CrxPayConfig, CrxPayErrorCode, CrxPayError, Result, Mode } from './types.js';
export type * from '@crxpay/types';
