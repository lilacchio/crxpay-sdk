/**
 * AES-GCM encrypted wrapper around chrome.storage.local for SDK secrets
 * (customer JWT, activated license key).
 *
 * The encryption key is derived deterministically from chrome.runtime.id, so
 * a value written by one extension cannot be decrypted by another (or by a
 * malicious extension reading the user's profile directory). This is *not* a
 * defense against a compromised renderer running inside our own extension —
 * any code in our service worker can call this helper. It raises the bar for
 * cross-extension snooping and for users hand-editing storage in DevTools.
 *
 * Format on disk:
 *   { v: 1, iv: <b64-12-bytes>, ct: <b64-ciphertext> }
 *
 * Migration: callers pass `legacyKey` to read(); on a hit we re-encrypt under
 * the new key and delete the legacy plaintext entry.
 */

interface EncryptedRecord {
  v: 1;
  iv: string;
  ct: string;
}

let _keyPromise: Promise<CryptoKey> | null = null;

function getKey(): Promise<CryptoKey> {
  if (_keyPromise) return _keyPromise;
  // Deterministic per-install key. PBKDF2(chrome.runtime.id) → AES-GCM-256.
  // The salt is fixed per SDK so different SDK versions on the same install
  // can read each other's data; rotating it would orphan stored secrets.
  const runtimeId = chrome.runtime.id;
  _keyPromise = (async () => {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(runtimeId),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode('crxpay.secure-storage.v1'),
        iterations: 100_000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  })();
  return _keyPromise;
}

function isEncryptedRecord(v: unknown): v is EncryptedRecord {
  return (
    !!v &&
    typeof v === 'object' &&
    (v as EncryptedRecord).v === 1 &&
    typeof (v as EncryptedRecord).iv === 'string' &&
    typeof (v as EncryptedRecord).ct === 'string'
  );
}

function bufToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function base64ToBuf(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/**
 * Encrypt and persist a string value.
 * Errors are swallowed (returns false) — callers treat persistence as
 * best-effort the same way they did with plaintext storage.
 */
export async function secureSet(storageKey: string, value: string): Promise<boolean> {
  try {
    const key = await getKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(value),
    );
    const record: EncryptedRecord = { v: 1, iv: bufToBase64(iv), ct: bufToBase64(ct) };
    await chrome.storage.local.set({ [storageKey]: record });
    return true;
  } catch {
    return false;
  }
}

/**
 * Read and decrypt. If `legacyKey` is supplied and the new key is empty, the
 * legacy plaintext value is read, re-encrypted under `storageKey`, and the
 * legacy entry is removed — so existing installs keep their data without
 * forcing a re-login or re-activation.
 */
export async function secureGet(
  storageKey: string,
  legacyKey?: string,
): Promise<string | null> {
  try {
    const result = await chrome.storage.local.get(storageKey);
    const stored = result[storageKey];
    if (isEncryptedRecord(stored)) {
      const key = await getKey();
      const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBuf(stored.iv).buffer as ArrayBuffer },
        key,
        base64ToBuf(stored.ct).buffer as ArrayBuffer,
      );
      return new TextDecoder().decode(plaintext);
    }

    // Migration path: read legacy plaintext, re-encrypt, drop the old key.
    if (legacyKey) {
      const legacy = await chrome.storage.local.get(legacyKey);
      const raw = legacy[legacyKey];
      if (typeof raw === 'string') {
        await secureSet(storageKey, raw);
        await chrome.storage.local.remove(legacyKey);
        return raw;
      }
      if (raw && typeof raw === 'object') {
        // AuthSession was previously stored as an object literal. Persist as
        // JSON so the helper stays string-typed.
        const json = JSON.stringify(raw);
        await secureSet(storageKey, json);
        await chrome.storage.local.remove(legacyKey);
        return json;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function secureRemove(storageKey: string, legacyKey?: string): Promise<void> {
  try {
    if (legacyKey) await chrome.storage.local.remove(legacyKey);
    await chrome.storage.local.remove(storageKey);
  } catch {
    // ignore
  }
}

/** Test-only: drop the cached key so a different chrome.runtime.id takes effect. */
export function _resetForTests(): void {
  _keyPromise = null;
}
