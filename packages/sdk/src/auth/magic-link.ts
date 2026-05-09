/**
 * Magic link authentication flow.
 *
 * Step 1: `requestMagicLink(email)` → POST /v1/sdk/auth/magic-link
 *   - Server generates a token, writes to KV (15 min TTL)
 *   - Sends email via Resend with a link to verify the token
 *
 * Step 2: User clicks link → browser opens verify URL → extension receives
 *   the token back (via deep link or a small verification page)
 *
 * Step 3: `verifyMagicLink(token)` → POST /v1/sdk/auth/verify
 *   - Server reads + deletes the KV token (one-time use)
 *   - Upserts customer in D1
 *   - Returns a customer JWT
 *   - SDK stores the JWT in chrome.storage.local for future requests
 */
import type { ApiClient } from '../api/client.js';
import type { Result } from '../types.js';
import { secureGet, secureSet, secureRemove } from '../storage/secure-storage.js';

const LEGACY_TOKEN_STORAGE_KEY = 'crxpay_customer_token';
const TOKEN_STORAGE_KEY = 'crxpay_customer_token_v2';

/** Stored after successful magic link verification. */
export interface AuthSession {
  token: string;
  customerId: string;
}

/** Trigger a magic link email. Returns immediately — no polling needed. */
export async function requestMagicLink(
  client: ApiClient,
  email: string,
  extensionId: string
): Promise<Result<void>> {
  return client.sendMagicLink(email, extensionId);
}

/**
 * Verify the token from the magic link click.
 * On success, stores the session JWT and wires it into the HTTP client
 * so future requests are authenticated as this customer.
 */
export async function verifyMagicLink(
  client: ApiClient,
  token: string
): Promise<Result<AuthSession>> {
  const result = await client.verifyMagicLink(token);
  if (!result.ok) return result;

  const session: AuthSession = {
    token: result.data.jwtToken,
    customerId: result.data.customerId,
  };

  // Persist session encrypted so a sibling extension reading the user's
  // profile can't lift the JWT and impersonate the customer.
  await secureSet(TOKEN_STORAGE_KEY, JSON.stringify(session));
  // Wire into client for future requests
  client.setAuthToken(session.token);

  return { ok: true, data: session };
}

/** Load a previously persisted session (called on SDK init). */
export async function loadSession(client: ApiClient): Promise<AuthSession | null> {
  const raw = await secureGet(TOKEN_STORAGE_KEY, LEGACY_TOKEN_STORAGE_KEY);
  if (!raw) return null;
  let session: AuthSession;
  try {
    session = JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
  if (!session?.token) return null;
  client.setAuthToken(session.token);
  return session;
}

/** Clear session on logout. */
export async function clearSession(client: ApiClient): Promise<void> {
  client.setAuthToken(null);
  await secureRemove(TOKEN_STORAGE_KEY, LEGACY_TOKEN_STORAGE_KEY);
}
