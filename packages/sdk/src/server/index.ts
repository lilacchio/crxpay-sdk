/**
 * @crxpay/sdk/server — server-side helpers for Node/Edge/Workers runtimes.
 *
 * This subpath is safe to import from backends (Next.js route handlers, Hono
 * workers, Express) — it has no chrome.* references and no browser-only APIs.
 *
 * Currently exposes `verifyWebhook(...)` for validating inbound crxpay
 * webhook payloads. The signing format matches
 * `apps/api/src/lib/webhook-signing.ts`:
 *
 *   Header: X-CrxPay-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256>
 *   Signed payload: "${timestamp}.${rawBody}"
 */

/** 5 minutes — same replay window we enforce on the platform side. */
const MAX_AGE_SECONDS = 300;

export interface VerifyWebhookResult {
  /** True iff the signature is valid and within the replay window. */
  valid: boolean;
  /** Parsed JSON body when valid; null otherwise. */
  event: unknown;
  /** Why verification failed, when `valid` is false. */
  reason?: 'missing_header' | 'malformed_header' | 'replay' | 'bad_signature' | 'invalid_json';
}

/**
 * Verify an inbound crxpay webhook request.
 *
 * Accepts either a Fetch `Request` / `Headers` object (Next.js, Hono,
 * Workers, Deno) or a plain `{ body, signature }` pair (Express-style
 * handlers that pre-buffer the raw body).
 *
 * Usage (Next.js route handler):
 *
 *   export async function POST(req: Request) {
 *     const body = await req.text();
 *     const result = await verifyWebhook({ body, request: req }, secret);
 *     if (!result.valid) return new Response('bad signature', { status: 400 });
 *     // handle result.event
 *   }
 */
export async function verifyWebhook(
  input: { body: string; request?: Request; signature?: string },
  secret: string
): Promise<VerifyWebhookResult> {
  const sigHeader = input.signature ?? input.request?.headers.get('x-crxpay-signature') ?? '';
  if (!sigHeader) return { valid: false, event: null, reason: 'missing_header' };

  const params: Record<string, string> = {};
  for (const part of sigHeader.split(',')) {
    const eq = part.indexOf('=');
    if (eq > 0) params[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  if (!params['t'] || !params['v1']) {
    return { valid: false, event: null, reason: 'malformed_header' };
  }

  const timestamp = parseInt(params['t'], 10);
  if (!Number.isFinite(timestamp)) {
    return { valid: false, event: null, reason: 'malformed_header' };
  }
  if (Math.abs(Date.now() / 1000 - timestamp) > MAX_AGE_SECONDS) {
    return { valid: false, event: null, reason: 'replay' };
  }

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const sigBytes = hexToBytes(params['v1']);
  if (!sigBytes) return { valid: false, event: null, reason: 'malformed_header' };

  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes.buffer as ArrayBuffer,
    new TextEncoder().encode(`${params['t']}.${input.body}`)
  );
  if (!ok) return { valid: false, event: null, reason: 'bad_signature' };

  try {
    return { valid: true, event: JSON.parse(input.body) };
  } catch {
    return { valid: false, event: null, reason: 'invalid_json' };
  }
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) return null;
    out[i] = byte;
  }
  return out;
}

export type { SubscriptionEvent } from '@crxpay/types';
