export interface Customer {
  id: string;
  extensionId: string;
  email: string;
  processorCustomerId: string | null;
  installId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

/**
 * Arbitrary key-value pairs attached to a customer for segmentation/analytics.
 * Equivalent to RevenueCat subscriber attributes.
 * Values must be strings. Set via SDK.setAttributes().
 */
export type CustomerAttributes = Record<string, string>;

/**
 * Full customer info returned by SDK — combines identity, attributes, and
 * first-seen date. Equivalent to RevenueCat's CustomerInfo (non-subscription part).
 */
export interface CustomerInfo {
  customerId: string;
  email: string;
  /** Anonymous device ID tracked before identify() is called. */
  installId: string | null;
  /** Developer-set attributes via setAttributes(). */
  attributes: CustomerAttributes;
  /** When this customer was first identified. */
  firstSeenAt: Date;
}
