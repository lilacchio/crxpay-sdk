import { describe, it, expect, beforeEach } from 'vitest';
import { getInstallId, clearInstallId, _resetCache } from '../lib/install-id.js';

beforeEach(() => {
  _resetCache();
});

describe('Install ID', () => {
  it('generates a UUID on first call', async () => {
    const id = await getInstallId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('returns the same ID on subsequent calls (memory cache)', async () => {
    const id1 = await getInstallId();
    const id2 = await getInstallId();
    expect(id1).toBe(id2);
    // storage.get called only once — subsequent calls hit memory cache
    expect(chrome.storage.local.get).toHaveBeenCalledTimes(1);
  });

  it('persists ID across memory cache resets (reads from storage)', async () => {
    const id1 = await getInstallId();
    _resetCache(); // simulate extension reload
    const id2 = await getInstallId();
    expect(id1).toBe(id2);
  });

  it('generates a new ID after clearInstallId()', async () => {
    const id1 = await getInstallId();
    await clearInstallId();
    _resetCache();
    const id2 = await getInstallId();
    expect(id1).not.toBe(id2);
  });

  it('writes ID to chrome.storage.local', async () => {
    await getInstallId();
    expect(chrome.storage.local.set).toHaveBeenCalledWith(
      expect.objectContaining({ crxpay_install_id: expect.any(String) })
    );
  });
});
