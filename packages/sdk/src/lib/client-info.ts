/**
 * Device/context detection for install analytics.
 *
 * All helpers are safe to call from a service worker — they don't touch the
 * DOM and fall back to sensible defaults when chrome.* or navigator is
 * unavailable (e.g. during tests or non-MV3 contexts).
 */

export type BrowserKind = 'chrome' | 'edge' | 'brave' | 'opera' | 'other';

/** Extension version from manifest.json — the single source of truth. */
export function getExtensionVersion(): string | undefined {
  try {
    return chrome.runtime.getManifest().version;
  } catch {
    return undefined;
  }
}

/** Navigator locale, e.g. "en-US". Used for geo-pricing + dashboard breakdowns. */
export function getLocale(): string | undefined {
  try {
    return typeof navigator !== 'undefined' ? navigator.language : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Classify the host browser. Chrome, Edge, Brave, and Opera all report
 * "Chrome" in their UA — we disambiguate via brand-specific APIs.
 *   - Brave exposes `navigator.brave`
 *   - Edge's UA contains "Edg/"
 *   - Opera's UA contains "OPR/"
 */
export function getBrowser(): BrowserKind {
  try {
    if (typeof navigator === 'undefined') return 'other';
    // Brave ships a tamper-resistant detection hook.
    const brave = (navigator as { brave?: { isBrave?: () => Promise<boolean> } }).brave;
    if (brave?.isBrave) return 'brave';
    const ua = navigator.userAgent ?? '';
    if (/\bEdg\//.test(ua)) return 'edge';
    if (/\bOPR\//.test(ua)) return 'opera';
    if (/\bChrome\//.test(ua)) return 'chrome';
    return 'other';
  } catch {
    return 'other';
  }
}
