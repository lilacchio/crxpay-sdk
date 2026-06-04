# Changelog

All notable changes to `@crxpay/sdk` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- AES-GCM encrypted storage for the activated license key and the customer
  JWT issued by magic-link verification. Storage key is derived from
  `chrome.runtime.id` via PBKDF2-100k, so a sibling extension reading the
  user's profile cannot decrypt the values.
- `sender.id` validation in `handleMessage` — messages from extensions
  other than the host are rejected.
- Zod pre-flight validation on every public method that calls the network
  (`identify`, `openCheckout`, `purchase`, `activateKey`, `showPaywall`).
  Malformed input is rejected before it reaches the API.
- `prepublishOnly` script wired to `pnpm test && pnpm build` so a broken
  build can never be published.
- Security smoke test suite at `src/__tests__/security-smoke.test.ts`
  covering tamper detection, cross-extension key isolation, encrypted
  storage round-trip, legacy plaintext migration, foreign-sender
  rejection, and validator coverage.

### Changed
- Build no longer ships JavaScript source maps (`vite.config.ts`) or
  TypeScript declaration source maps (`tsconfig.json`). Public consumers
  no longer have a path back to unminified source.
- `package.json` `exports` order: `types` now comes before `import` /
  `require` so TypeScript strict resolvers pick the correct `.d.ts`.
- `package.json` declares `sideEffects: false` for tree-shakeable
  consumption of `/react`.

### Migration notes
- Existing installs with a plaintext `crxpay_license_key` or
  `crxpay_customer_token` in `chrome.storage.local` are migrated
  transparently on the next read — the SDK re-encrypts under
  `_v2`-suffixed keys and deletes the legacy entry. No customer action
  required.

## [0.1.2] - 2026-06-04

### Fixed
- Cold-start race in the background context: the install id is now pinned on the
  API client before the first `getSubscription()` call. On a service-worker cold
  start the first call could previously run before install registration finished
  and miss the `X-CrxPay-Install-Id` header, so a freshly-paid user briefly read
  "free" until the next refresh. (`fetchAndCache` now resolves the memoized
  install id up front, mirroring the experiments path.)

## [0.1.1]

### Changed
- Default hosted page URL → `https://payment.crxpay.io` and API base →
  `https://api.crxpay.io` (was the retired Vercel host).
- Content-script context passes the background `Result` through verbatim instead
  of double-wrapping it.
- Background seeds `currentStatus` from the signed cache once per worker so
  `onPaid` no longer re-fires on every cold start.

## [0.1.0] - unreleased

Initial preview release. Not yet published to npm — see
`todo.md` → "Phase SHIP" for the full readiness checklist.

### Highlights
- HMAC-signed offline subscription cache (the headline differentiator vs
  ExtPay).
- XState v5 finite state machine — no invalid subscription transitions.
- MV3-native: every network call is proxied through the background
  service worker; no CORS errors from popup or content contexts.
- Stripe Connect integration with a 0% / 2.5% platform-fee tier model.
- Entitlements API (`subscription.hasEntitlement('pro')`).
- License-key activation with offline format + checksum verification.
- React integration (`<CrxPayProvider>`, `useSubscription`,
  `useOpenCheckout`).
- Optional server-side license-key verifier for developers who want to
  validate keys on their own backend.

[Unreleased]: https://github.com/lilacchio/crxpay-sdk/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/lilacchio/crxpay-sdk/releases/tag/v0.1.0
