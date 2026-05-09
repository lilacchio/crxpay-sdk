/**
 * Zod schemas for every API response the SDK consumes.
 * These validate at runtime that the server returns the expected shape.
 * If validation fails, the SDK returns NETWORK_UNAVAILABLE rather than
 * crashing with a type error at some downstream usage site.
 */
import { z } from 'zod';

// ─── Shared primitives ────────────────────────────────────────────────────────

const isoDate = z.string().nullable();

// ─── GET /v1/sdk/subscription ─────────────────────────────────────────────────

export const SubscriptionStatusSchema = z.enum([
  'none',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'recovered',
  'paused',
  'expired',
  'unknown',
]);

export const EntitlementSchema = z.object({
  identifier: z.string(),
  expiresAt: isoDate,
});

export const SubscriptionDiscountSchema = z.object({
  code: z.string(),
  type: z.enum(['percentage', 'fixed', 'first_n_months']),
  amount: z.number(),
  endsAt: isoDate,
});

export const SubscriptionResponseSchema = z.object({
  customerId: z.string(),
  status: SubscriptionStatusSchema,
  isActive: z.boolean(),
  isInGracePeriod: z.boolean(),
  currentPeriodEnd: isoDate,
  renewsAt: isoDate,
  graceUntil: isoDate,
  cancelAtPeriodEnd: z.boolean(),
  trialEnd: isoDate,
  pausedAt: isoDate,
  discount: SubscriptionDiscountSchema.nullable().optional(),
  seat: z.object({ used: z.number().int().nonnegative(), of: z.number().int().positive() }).optional(),
  licenseBacked: z.boolean().optional(),
  entitlements: z.array(EntitlementSchema),
});

export type SubscriptionApiResponse = z.infer<typeof SubscriptionResponseSchema>;

// ─── GET /v1/sdk/offerings ───────────────────────────────────────────────────

export const PackageTypeSchema = z.enum([
  'monthly',
  'annual',
  'lifetime',
  'weekly',
  'custom',
]);

export const OfferingPriceSchema = z.object({
  id: z.string(),
  processorPriceId: z.string(),
  currency: z.string(),
  amountCents: z.number().int().nonnegative(),
  interval: z.enum(['month', 'year']).nullable(),
  trialDays: z.number().int().nonnegative(),
});

export const OfferingPackageSchema = z.object({
  id: z.string(),
  type: PackageTypeSchema,
  identifier: z.string(),
  productId: z.string(),
  productName: z.string(),
  price: OfferingPriceSchema,
});

export const OfferingSchema = z.object({
  identifier: z.string(),
  packages: z.array(OfferingPackageSchema),
});

export const OfferingsResponseSchema = z.object({
  current: OfferingSchema.nullable(),
  all: z.record(z.string(), OfferingSchema),
});

// ─── POST /v1/sdk/identify ───────────────────────────────────────────────────

export const IdentifyResponseSchema = z.object({
  customerId: z.string(),
  email: z.string().nullable().optional(),
  externalUserId: z.string().nullable().optional(),
  installId: z.string().nullable(),
  firstSeenAt: z.string(),
  isNew: z.boolean().optional(),
  jwtToken: z.string().optional(),
});

// ─── POST /v1/sdk/register-install ───────────────────────────────────────────

export const RegisterInstallResponseSchema = z.object({
  customerId: z.string(),
  isNew: z.boolean(),
});

// ─── POST /v1/sdk/checkout ───────────────────────────────────────────────────

export const CheckoutResponseSchema = z.object({
  url: z.string().url(),
});

// ─── POST /v1/sdk/portal ─────────────────────────────────────────────────────

export const PortalResponseSchema = z.object({
  url: z.string().url(),
});

// ─── POST /v1/sdk/auth/magic-link ────────────────────────────────────────────

export const MagicLinkResponseSchema = z.object({
  sent: z.boolean(),
});

// ─── POST /v1/sdk/auth/verify ────────────────────────────────────────────────

export const AuthVerifyResponseSchema = z.object({
  token: z.string(),
  customerId: z.string(),
});

// ─── POST /v1/sdk/licenses/activate ──────────────────────────────────────────

export const LicenseActivateResponseSchema = z.object({
  activated: z.literal(true),
  seat: z.object({ used: z.number().int().nonnegative(), of: z.number().int().positive() }),
  expiresAt: isoDate,
  entitlements: z.array(EntitlementSchema),
});

export type LicenseActivateResponse = z.infer<typeof LicenseActivateResponseSchema>;

export const LicenseDeactivateResponseSchema = z.object({
  deactivated: z.literal(true),
});
