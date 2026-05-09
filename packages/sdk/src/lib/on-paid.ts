/**
 * Shared onPaid listener registry for non-background contexts.
 *
 * Popup / options / sidepanel / content script contexts don't own the
 * subscription state machine — background does. Instead, they hook into
 * chrome.runtime.onMessage and filter for the `CRXPAY_EVENT_PAID` broadcast.
 *
 * Registration is idempotent: the first addListener call installs the
 * chrome.runtime.onMessage handler; subsequent calls just add to the set.
 */
import type { Subscription } from '@crxpay/types';
import { isCrxPayEvent } from '../messaging/protocol.js';

type PaidListener = (subscription: Subscription) => void;

const listeners = new Set<PaidListener>();
let installed = false;

function install() {
  if (installed) return;
  installed = true;

  // Service workers in MV3 lose their top-level listeners across restarts.
  // That's fine for UI/content contexts — those only live as long as the
  // page / popup, and re-install on reload.
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

  chrome.runtime.onMessage.addListener((msg) => {
    if (!isCrxPayEvent(msg)) return;
    if (msg.type !== 'CRXPAY_EVENT_PAID') return;
    for (const fn of listeners) {
      try {
        fn(msg.subscription);
      } catch {
        // Listener errors must not break other listeners or the message channel.
      }
    }
  });
}

export const onPaid = {
  addListener(fn: PaidListener): () => void {
    install();
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  removeListener(fn: PaidListener): void {
    listeners.delete(fn);
  },
};

/** Test-only: reset the registry between tests. */
export function _resetOnPaidForTests(): void {
  listeners.clear();
  installed = false;
}
