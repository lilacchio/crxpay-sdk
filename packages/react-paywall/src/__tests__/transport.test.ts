import { describe, it, expect } from 'vitest';
import { detectContext } from '../transport/index.js';

describe('detectContext', () => {
  it('returns "web" when chrome.runtime is unavailable', () => {
    // happy-dom doesn't ship chrome.*; this is the default.
    expect(detectContext()).toBe('web');
  });

  it('returns "extension" when chrome.runtime.id is set', () => {
    const original = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome?: unknown }).chrome = { runtime: { id: 'fake-ext-id' } };
    try {
      expect(detectContext()).toBe('extension');
    } finally {
      (globalThis as { chrome?: unknown }).chrome = original;
    }
  });
});
