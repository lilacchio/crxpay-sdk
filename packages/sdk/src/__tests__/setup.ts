/**
 * Vitest global setup — mocks the chrome extension APIs.
 * Uses an in-memory store so get/set/remove behave realistically across calls.
 */
import { vi, beforeEach } from 'vitest';

// ─── In-memory chrome.storage.local ──────────────────────────────────────────
const _store: Record<string, unknown> = {};

function clearStore() {
  for (const key of Object.keys(_store)) delete _store[key];
}

const storageMock = {
  get: vi.fn(async (keys: string | string[]) => {
    const keyArr = typeof keys === 'string' ? [keys] : keys;
    const result: Record<string, unknown> = {};
    for (const k of keyArr) {
      if (k in _store) result[k] = _store[k];
    }
    return result;
  }),
  set: vi.fn(async (items: Record<string, unknown>) => {
    Object.assign(_store, items);
  }),
  remove: vi.fn(async (keys: string | string[]) => {
    const keyArr = typeof keys === 'string' ? [keys] : keys;
    for (const k of keyArr) delete _store[k];
  }),
  clear: vi.fn(async () => clearStore()),
};

// ─── chrome global ────────────────────────────────────────────────────────────
const chromeMock = {
  runtime: {
    id: 'test-extension-id-abc123',
    sendMessage: vi.fn(),
    lastError: undefined as chrome.runtime.LastError | undefined,
  },
  storage: {
    local: storageMock,
  },
  alarms: {
    create: vi.fn(),
    clear: vi.fn(),
    onAlarm: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  tabs: {
    create: vi.fn(),
  },
};

// @ts-expect-error — assigning partial chrome mock to global
globalThis.chrome = chromeMock;

// Reset mock call counts + storage before each test
beforeEach(() => {
  clearStore();
  vi.clearAllMocks();

  // Re-bind implementations after clearAllMocks resets them
  storageMock.get.mockImplementation(async (keys: string | string[]) => {
    const keyArr = typeof keys === 'string' ? [keys] : keys;
    const result: Record<string, unknown> = {};
    for (const k of keyArr) {
      if (k in _store) result[k] = _store[k];
    }
    return result;
  });
  storageMock.set.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(_store, items);
  });
  storageMock.remove.mockImplementation(async (keys: string | string[]) => {
    const keyArr = typeof keys === 'string' ? [keys] : keys;
    for (const k of keyArr) delete _store[k];
  });
  storageMock.clear.mockImplementation(async () => clearStore());
});
