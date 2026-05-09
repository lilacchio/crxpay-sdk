/**
 * Anonymous device identity.
 *
 * Generates a stable UUID for the extension installation on first call,
 * persists it in chrome.storage.local. This tracks the user before they
 * call identify() with an email — equivalent to RevenueCat's anonymous ID.
 *
 * Cleared on logout() so a fresh install gets a fresh ID.
 */

const STORAGE_KEY = 'crxpay_install_id';

let _cached: string | null = null;

/**
 * Get (or generate) the anonymous install ID.
 * Cached in memory after the first call to avoid storage round-trips.
 */
export async function getInstallId(): Promise<string> {
  if (_cached) return _cached;

  const result = await chrome.storage.local.get(STORAGE_KEY);
  if (result[STORAGE_KEY] && typeof result[STORAGE_KEY] === 'string') {
    _cached = result[STORAGE_KEY] as string;
    return _cached;
  }

  const id = crypto.randomUUID();
  await chrome.storage.local.set({ [STORAGE_KEY]: id });
  _cached = id;
  return id;
}

/** Clear the install ID on logout. The next call to getInstallId() will generate a new one. */
export async function clearInstallId(): Promise<void> {
  _cached = null;
  await chrome.storage.local.remove(STORAGE_KEY);
}

/** Exposed for testing only — resets the in-memory cache. */
export function _resetCache(): void {
  _cached = null;
}
