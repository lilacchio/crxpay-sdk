/**
 * <Paywall config={…}/> — the renderer for paywall configs from the visual
 * editor / templates / (future) AI generation. Iterates `config.blocks`,
 * dispatches each to the right block component, and auto-injects CWS
 * compliance disclosures from `config.policy` into the footer.
 *
 * Two ways to mount:
 *   1. Inside an existing <CrxPayProvider> — pass only `config`. The paywall
 *      inherits the provider's transport + customer.
 *   2. Standalone — pass `apiKey` (and `customerEmail` on the web) and the
 *      paywall will mount its own provider.
 *
 * Every block is wrapped in a per-block error boundary, so a single bad
 * block can't crash the rest of the paywall.
 */
import { Component, useContext, useMemo, type ReactNode } from 'react';
import type {
  PaywallBlock,
  PaywallConfig,
  PaywallTheme,
  PaywallPolicy,
} from '@crxpay/types';
import { CrxPayContext, CrxPayProvider, type CrxPayProviderProps } from './provider.js';
import {
  HeroBlock, PlansBlock, FeaturesBlock, TestimonialsBlock, FaqBlock,
  ComparisonBlock, TrustBlock, CtaBlock, CosmeticGridBlock,
} from './blocks/index.js';
import type { BrandTheme } from './theme.js';

export interface PaywallProps {
  /** The full PaywallConfig — usually loaded from the SDK or a template. */
  config: PaywallConfig;
  /**
   * Optional pass-through to a managed CrxPayProvider. Omit when the paywall
   * is rendered inside an existing provider (e.g. an extension popup).
   */
  apiKey?: string;
  customerEmail?: string;
  /** Override the surface from config.surface. Useful in the visual editor's
   *  preview-width tabs (popup / overlay / web). */
  surfaceOverride?: PaywallConfig['surface'];
}

export function Paywall({ config, apiKey, customerEmail, surfaceOverride }: PaywallProps) {
  const ctx = useContext(CrxPayContext);
  const surface = surfaceOverride ?? config.surface;

  const theme = useMemo<Partial<BrandTheme>>(() => paywallThemeToBrand(config.theme), [config.theme]);

  // Render the body + theme attrs. Wrapped in a self-contained provider only
  // when we're not already inside one.
  const body = (
    <PaywallSurface config={config} surface={surface}>
      {config.blocks
        .filter((b) => !b.hidden)
        .map((block) => (
          <BlockSwitch key={block.id} block={block} />
        ))}
      <PolicyFooter policy={config.policy} />
    </PaywallSurface>
  );

  if (ctx) return <ThemedScope theme={theme}>{body}</ThemedScope>;

  if (!apiKey) {
    return (
      <div role="alert" style={{ padding: 16, color: 'var(--crxpay-danger,#DC2626)' }}>
        &lt;Paywall&gt; rendered outside a &lt;CrxPayProvider&gt; — pass an{' '}
        <code>apiKey</code> prop or wrap the tree.
      </div>
    );
  }
  const providerProps: CrxPayProviderProps = {
    apiKey,
    customerEmail,
    theme,
    children: body,
  };
  return <CrxPayProvider {...providerProps} />;
}

/**
 * When the paywall is inside an existing provider we still need a localized
 * `[data-crxpay-root]` so the scoped CSS variables apply to a fresh subtree
 * with this paywall's theme — without overwriting the outer provider's vars.
 */
function ThemedScope({ theme, children }: { theme: Partial<BrandTheme>; children: ReactNode }) {
  return (
    <div data-crxpay-root="" style={paywallThemeToInlineStyles(theme)}>
      {children}
    </div>
  );
}

function PaywallSurface({
  config, surface, children,
}: {
  config: PaywallConfig;
  surface: PaywallConfig['surface'];
  children: ReactNode;
}) {
  const surfaceStyles: React.CSSProperties = {};
  if (config.theme.pageBackground) {
    (surfaceStyles as Record<string, string>)['--crxpay-page-background'] = config.theme.pageBackground;
  }
  if (config.theme.pageBackgroundImage) {
    (surfaceStyles as Record<string, string>)['--crxpay-page-background-image'] =
      `url("${config.theme.pageBackgroundImage}")`;
  }
  return (
    <div
      className="crxpay-paywall"
      data-surface={surface}
      data-decoration={config.theme.decoration && config.theme.decoration !== 'none' ? config.theme.decoration : undefined}
      style={surfaceStyles}
    >
      {children}
    </div>
  );
}

function BlockSwitch({ block }: { block: PaywallBlock }) {
  return (
    <BlockBoundary blockId={block.id} blockType={block.type}>
      <BlockBody block={block} />
    </BlockBoundary>
  );
}

function BlockBody({ block }: { block: PaywallBlock }) {
  switch (block.type) {
    case 'hero': return <HeroBlock block={block} />;
    case 'plans': return <PlansBlock block={block} />;
    case 'features': return <FeaturesBlock block={block} />;
    case 'testimonials': return <TestimonialsBlock block={block} />;
    case 'faq': return <FaqBlock block={block} />;
    case 'comparison': return <ComparisonBlock block={block} />;
    case 'trust': return <TrustBlock block={block} />;
    case 'cta': return <CtaBlock block={block} />;
    case 'cosmetic-grid': return <CosmeticGridBlock block={block} />;
    default: {
      // Exhaustiveness check — TS will complain if a new block type is added
      // to the schema but not handled here.
      const _exhaustive: never = block;
      void _exhaustive;
      return null;
    }
  }
}

class BlockBoundary extends Component<
  { blockId: string; blockType: string; children: ReactNode },
  { hasError: boolean; error?: Error }
> {
  state = { hasError: false } as { hasError: boolean; error?: Error };
  static getDerivedStateFromError(err: Error) { return { hasError: true, error: err }; }
  componentDidCatch(error: Error) {
    // eslint-disable-next-line no-console
    console.error(`[crxpay] block "${this.props.blockType}" (#${this.props.blockId}) failed:`, error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            padding: 12,
            borderRadius: 8,
            background: 'rgba(220,38,38,0.06)',
            color: 'var(--crxpay-danger,#DC2626)',
            fontSize: 12,
          }}
        >
          Couldn&apos;t render this block. The rest of the paywall is unaffected.
        </div>
      );
    }
    return this.props.children;
  }
}

function PolicyFooter({ policy }: { policy: PaywallPolicy }) {
  if (!policy) return null;
  // CWS-compliance mode renders the strict template; otherwise just the
  // links the developer chose to expose.
  const refundLine =
    policy.refund === 'no-refunds' ? 'No refunds.'
    : policy.refund === 'standard' ? 'Refunds available within 14 days of purchase.'
    : (policy.refund as { custom: string }).custom;

  return (
    <p className="crxpay-policy">
      {policy.enforceCwsCompliance ? (
        <>
          {refundLine}{' '}
          {policy.termsUrl && <a href={policy.termsUrl} target="_blank" rel="noreferrer">Terms</a>}
          {policy.termsUrl && policy.privacyUrl && ' · '}
          {policy.privacyUrl && <a href={policy.privacyUrl} target="_blank" rel="noreferrer">Privacy</a>}
          {' · '}
          <span>You can cancel anytime in your account.</span>
        </>
      ) : (
        <>
          {policy.termsUrl && <a href={policy.termsUrl} target="_blank" rel="noreferrer">Terms</a>}
          {policy.termsUrl && policy.privacyUrl && ' · '}
          {policy.privacyUrl && <a href={policy.privacyUrl} target="_blank" rel="noreferrer">Privacy</a>}
        </>
      )}
    </p>
  );
}

// ─── Theme adapter ─────────────────────────────────────────────────────────
// PaywallTheme (config-side) is a superset of BrandTheme (component-side).
// We forward the colour + typography tokens 1:1 and inject the extras
// (pageBackground, decoration) via CSS variables on the surface element.

function paywallThemeToBrand(theme: PaywallTheme): Partial<BrandTheme> {
  return {
    accent: theme.accent,
    accentForeground: theme.accentForeground,
    text: theme.text,
    textMuted: theme.textMuted,
    textFaint: theme.textFaint,
    surface: theme.surface,
    surfaceMuted: theme.surfaceMuted,
    border: theme.border,
    borderActive: theme.borderActive,
    success: theme.success,
    danger: theme.danger,
    radius: theme.radius,
    fontHeading: theme.fontHeading,
    fontBody: theme.fontBody,
    backdrop: theme.backdrop,
  } as Partial<BrandTheme>;
}

function paywallThemeToInlineStyles(theme: Partial<BrandTheme>): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(theme)) {
    if (v == null) continue;
    const cssKey = `--crxpay-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
    out[cssKey] = String(v);
  }
  return out as React.CSSProperties;
}
