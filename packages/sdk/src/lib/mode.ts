/**
 * Mode detection: test vs live.
 *
 * Chrome extensions installed from the Web Store expose `update_url` on their
 * manifest (Google writes it automatically on publish). Unpacked extensions
 * loaded locally by the developer have no `update_url`. That's the signal we
 * use to auto-enable test mode during development.
 *
 * The heuristic is robust: developers never manually add `update_url` (that
 * would only cause their store-published extension to fight itself), and the
 * Web Store always writes it on publish, so the field reliably identifies
 * "is this a development build".
 */
import type { Mode } from '../types.js';

export function isUnpackedExtension(): boolean {
  try {
    if (typeof chrome === 'undefined' || !chrome.runtime?.getManifest) return false;
    const manifest = chrome.runtime.getManifest() as chrome.runtime.Manifest & {
      update_url?: string;
    };
    return !manifest.update_url;
  } catch {
    // If we can't read the manifest (e.g. called outside extension context),
    // default to false — safer to assume live mode than accidentally ship
    // test mode to production users.
    return false;
  }
}

/**
 * Resolve the effective mode from the `testMode` config value.
 *   - `true`  → 'test'
 *   - `false` → 'live'
 *   - `'auto'` or undefined → 'test' on unpacked, 'live' on store-installed
 */
export function resolveMode(testMode: boolean | 'auto' | undefined): Mode {
  if (testMode === true) return 'test';
  if (testMode === false) return 'live';
  return isUnpackedExtension() ? 'test' : 'live';
}
