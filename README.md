# crxpay SDK

Open-source TypeScript SDK + React paywall components for [crxpay](https://crxpay.io) — Chrome Extension Subscriptions, Paywalls & A/B Testing.

## Packages

| Package | npm | Source |
| --- | --- | --- |
| [`@crxpay/sdk`](https://www.npmjs.com/package/@crxpay/sdk) | core SDK — MV3-native, signed offline cache, XState | [packages/sdk](./packages/sdk) |
| [`@crxpay/react-paywall`](https://www.npmjs.com/package/@crxpay/react-paywall) | drop-in React paywall components | [packages/react-paywall](./packages/react-paywall) |
| [`@crxpay/types`](https://www.npmjs.com/package/@crxpay/types) | shared TypeScript types | [packages/types](./packages/types) |

## Install

```bash
npm install @crxpay/sdk
# or with React paywall components
npm install @crxpay/sdk @crxpay/react-paywall framer-motion
```

## Quick start

See the [SDK README](./packages/sdk/README.md#quick-start-background-service-worker) for the 10-line MV3 setup, or the full docs at [docs.crxpay.io](https://docs.crxpay.io).

## Local development

```bash
pnpm install
pnpm -r build
pnpm -r test
```

The packages are linked via pnpm workspaces — edits to `packages/types` are immediately visible to `packages/sdk`.

## Issues + contributions

- 🐛 [File an issue](https://github.com/lilacchio/crxpay-sdk/issues)
- 💬 [Live chat on crxpay.io](https://crxpay.io) (bottom-right)
- 📧 hello@crxpay.io

PRs welcome — please open an issue first to discuss anything non-trivial.

## License

MIT — see [LICENSE](./LICENSE).
