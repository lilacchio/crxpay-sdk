/**
 * Pre-flight input validation for SDK public methods.
 *
 * The backend re-validates everything (zod schemas in apps/api), but
 * validating in the SDK gives developers fast, local feedback and prevents
 * malformed payloads (10MB strings, control chars, etc.) from hitting the
 * network. All validators return strings so callers can fold them into the
 * existing `Result<T>` error envelope without throwing.
 */
import { z } from 'zod';

const EmailSchema = z.string().trim().email().max(254);
const ExternalUserIdSchema = z.string().trim().min(1).max(255);
// Stripe price ids: `price_<alnum>` (test mode adds suffixes). Allow our own
// internal price ids which are uuids — be permissive on charset, strict on len.
const PriceIdSchema = z.string().trim().min(3).max(255).regex(/^[A-Za-z0-9_\-]+$/);
const CouponSchema = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_\-]+$/);
const DeviceFingerprintSchema = z.string().trim().min(1).max(255);
const PlanSchema = z.string().trim().min(1).max(255);

export type ValidationError = string;

export function validateIdentify(opts: { email?: string; externalUserId?: string }): ValidationError | null {
  if (opts.email !== undefined) {
    const parsed = EmailSchema.safeParse(opts.email);
    if (!parsed.success) return 'identify(): invalid email';
  }
  if (opts.externalUserId !== undefined) {
    const parsed = ExternalUserIdSchema.safeParse(opts.externalUserId);
    if (!parsed.success) return 'identify(): invalid externalUserId';
  }
  return null;
}

export function validatePriceId(priceId: string | undefined): ValidationError | null {
  if (priceId === undefined) return null;
  return PriceIdSchema.safeParse(priceId).success ? null : 'invalid priceId';
}

export function validateCoupon(coupon: string | undefined): ValidationError | null {
  if (coupon === undefined) return null;
  return CouponSchema.safeParse(coupon).success ? null : 'invalid coupon';
}

export function validateDeviceFingerprint(fp: string | undefined): ValidationError | null {
  if (fp === undefined) return null;
  return DeviceFingerprintSchema.safeParse(fp).success ? null : 'invalid deviceFingerprint';
}

export function validatePlan(plan: string | undefined): ValidationError | null {
  if (plan === undefined) return null;
  return PlanSchema.safeParse(plan).success ? null : 'invalid plan';
}
