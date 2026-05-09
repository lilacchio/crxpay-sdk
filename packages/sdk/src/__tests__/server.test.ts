/**
 * Tests for @crxpay/sdk/server — verifyWebhook.
 *
 * Signs a payload with the platform's webhook-signing primitive and verifies
 * the SDK accepts it. Also checks the rejection paths: missing header,
 * malformed header, replay, bad signature, invalid JSON.
 */
import { describe, it, expect } from 'vitest';
import { verifyWebhook } from '../server/index.js';

const SECRET = 'whsec_test_1234567890';

async function sign(body: string, secret: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const buf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${timestamp}.${body}`)
  );
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `t=${timestamp},v1=${hex}`;
}

describe('verifyWebhook', () => {
  it('accepts a freshly signed payload and parses JSON', async () => {
    const body = JSON.stringify({ type: 'subscription.created', id: 'sub_1' });
    const ts = Math.floor(Date.now() / 1000);
    const signature = await sign(body, SECRET, ts);

    const res = await verifyWebhook({ body, signature }, SECRET);
    expect(res.valid).toBe(true);
    expect(res.event).toEqual({ type: 'subscription.created', id: 'sub_1' });
  });

  it('reads the signature from a Fetch Request', async () => {
    const body = JSON.stringify({ ok: true });
    const ts = Math.floor(Date.now() / 1000);
    const signature = await sign(body, SECRET, ts);

    const request = new Request('https://example.com/hook', {
      method: 'POST',
      headers: { 'x-crxpay-signature': signature, 'content-type': 'application/json' },
      body,
    });
    const res = await verifyWebhook({ body, request }, SECRET);
    expect(res.valid).toBe(true);
  });

  it('rejects when no signature header is present', async () => {
    const res = await verifyWebhook({ body: '{}' }, SECRET);
    expect(res).toMatchObject({ valid: false, reason: 'missing_header' });
  });

  it('rejects a malformed signature header', async () => {
    const res = await verifyWebhook({ body: '{}', signature: 'not-a-header' }, SECRET);
    expect(res).toMatchObject({ valid: false, reason: 'malformed_header' });
  });

  it('rejects replays older than 5 minutes', async () => {
    const body = '{}';
    const oldTs = Math.floor(Date.now() / 1000) - 600; // 10 min ago
    const signature = await sign(body, SECRET, oldTs);
    const res = await verifyWebhook({ body, signature }, SECRET);
    expect(res).toMatchObject({ valid: false, reason: 'replay' });
  });

  it('rejects a payload signed with a different secret', async () => {
    const body = '{}';
    const ts = Math.floor(Date.now() / 1000);
    const signature = await sign(body, 'wrong_secret', ts);
    const res = await verifyWebhook({ body, signature }, SECRET);
    expect(res).toMatchObject({ valid: false, reason: 'bad_signature' });
  });

  it('rejects a signed but non-JSON body', async () => {
    const body = 'not json';
    const ts = Math.floor(Date.now() / 1000);
    const signature = await sign(body, SECRET, ts);
    const res = await verifyWebhook({ body, signature }, SECRET);
    expect(res).toMatchObject({ valid: false, reason: 'invalid_json' });
  });
});
