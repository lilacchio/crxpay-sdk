/**
 * Offline license-key format + checksum verification.
 *
 * Port of apps/api/src/lib/license-keys.ts (generation + server verify live
 * there). Keeping a tiny SDK-side copy means we can reject mistyped keys in
 * the popup with zero network round-trip before calling /activate.
 *
 * Key format: `CRXP-XXXX-XXXX-XXXX-XXXX-XXXX` = 20 Crockford-base32 chars
 * encoding 12 bytes = 10 random || 2-byte sha256(random) checksum.
 */

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RANDOM_BYTES = 10;
const CHECKSUM_BYTES = 2;
const PAYLOAD_BYTES = RANDOM_BYTES + CHECKSUM_BYTES;

function crockfordDecode(s: string): Uint8Array {
  const norm = s.toUpperCase().replace(/-/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of norm) {
    const idx = CROCKFORD.indexOf(c);
    if (idx < 0) throw new Error('invalid_char');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer);
  return new Uint8Array(buf);
}

function parseKey(key: string): Uint8Array | null {
  const trimmed = key.trim();
  if (!/^CRXP-[A-Z0-9-]+$/i.test(trimmed)) return null;
  try {
    const body = trimmed.slice(5);
    const bytes = crockfordDecode(body);
    if (bytes.length !== PAYLOAD_BYTES) return null;
    return bytes;
  } catch {
    return null;
  }
}

/** Cheap structural check — no hashing. Useful for input enable/disable. */
export function isStructurallyValidKey(key: string): boolean {
  return parseKey(key) !== null;
}

/**
 * Full offline check: structure + sha256 checksum match. Returns true only if
 * the key parses and the embedded checksum matches sha256(random-bytes).
 * Does NOT prove the key exists in our DB — only that it could have been
 * minted by us.
 */
export async function verifyKeySignature(key: string): Promise<boolean> {
  const bytes = parseKey(key);
  if (!bytes) return false;
  const random = bytes.slice(0, RANDOM_BYTES);
  const claimed = bytes.slice(RANDOM_BYTES);
  const digest = await sha256(random);
  for (let i = 0; i < CHECKSUM_BYTES; i++) {
    if (claimed[i] !== digest[i]) return false;
  }
  return true;
}
