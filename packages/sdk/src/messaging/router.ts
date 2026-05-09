/**
 * MV3 cross-context message router.
 *
 * MV3 content scripts cannot make cross-origin network requests.
 * All SDK calls from content scripts are forwarded to the background
 * service worker via chrome.runtime.sendMessage.
 *
 * This router is used by the background context to dispatch incoming
 * CRXPAY_* messages to the correct handler method.
 */
import type { CrxPayMessage } from './protocol.js';

export type MessageHandler = (message: CrxPayMessage) => Promise<unknown>;

/**
 * Dispatch a CRXPAY_* message to the correct handler.
 * Used inside the background context's `handleMessage()` method.
 *
 * Returns false if the message type is not a CRXPAY_* message (caller should
 * not respond to it).
 */
export function dispatchMessage(
  message: unknown,
  handlers: Partial<Record<CrxPayMessage['type'], MessageHandler>>
): Promise<unknown> | false {
  if (
    typeof message !== 'object' ||
    message === null ||
    !('type' in message) ||
    typeof (message as Record<string, unknown>).type !== 'string'
  ) {
    return false;
  }

  const msg = message as CrxPayMessage;
  if (!msg.type.startsWith('CRXPAY_')) return false;

  const handler = handlers[msg.type];
  if (!handler) {
    return Promise.resolve({ ok: false, error: { code: 'EXTENSION_CONTEXT_INVALID', message: `Unknown message type: ${msg.type}` } });
  }

  return handler(msg);
}

/**
 * Detect the current extension execution context.
 * Used to decide whether to handle a call directly or forward it to background.
 *
 * - 'background': service worker — can make network requests
 * - 'ui': popup / options / sidepanel — should send to background
 * - 'content': content script — must send to background (CORS restriction)
 */
export type ExtensionContext = 'background' | 'ui' | 'content';

export function detectContext(): ExtensionContext {
  // Service workers don't have window
  if (typeof window === 'undefined') return 'background';
  // Content scripts have document but no access to extension pages API
  try {
    // chrome.extension.getBackgroundPage() throws in content scripts
    // We detect content scripts by checking for document.body presence and
    // the absence of the extension URL
    if (
      typeof document !== 'undefined' &&
      !location.href.startsWith('chrome-extension://')
    ) {
      return 'content';
    }
  } catch {
    return 'content';
  }
  return 'ui';
}
