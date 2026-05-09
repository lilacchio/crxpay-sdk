/**
 * Theme tokens — every visible value in the components is driven by one of
 * these. The provider serializes the active theme to CSS custom properties on
 * the wrapping element, so themes can be swapped at runtime (theme picker,
 * dark/light) without re-rendering each component.
 *
 * Why CSS vars instead of props? They cascade: a single style attribute on
 * <CrxPayProvider> retheme everything underneath, including portaled modals
 * that aren't in the provider's React subtree.
 */

export interface BrandTheme {
  /** Primary CTA + selected-state accent. */
  accent: string;
  /** Text colour on top of `accent` (usually white). */
  accentForeground: string;
  /** Page text. */
  text: string;
  /** Muted body copy. */
  textMuted: string;
  /** Tertiary text — labels, helpers, footnotes. */
  textFaint: string;
  /** Surface colour for cards / modal body. */
  surface: string;
  /** One step warmer than surface — page bg, hover. */
  surfaceMuted: string;
  /** Border colour on cards / inputs. */
  border: string;
  /** Border colour on the *selected* card. Defaults to accent at runtime. */
  borderActive: string;
  /** Success / savings green. */
  success: string;
  /** Destructive / error red. */
  danger: string;
  /** Card / button border-radius. */
  radius: string;
  /** Heading font stack. */
  fontHeading: string;
  /** Body font stack. */
  fontBody: string;
  /** Modal backdrop colour (with alpha). */
  backdrop: string;
}

export const DEFAULT_THEME: BrandTheme = {
  accent: '#5C70D6',
  accentForeground: '#FFFFFF',
  text: '#1F1F47',
  textMuted: '#6B7280',
  textFaint: '#9CA3AF',
  surface: '#FFFFFF',
  surfaceMuted: '#FAFBFC',
  border: '#EEF0F5',
  // Falls back to accent in CSS via a separate var, but expose for full override.
  borderActive: '#5C70D6',
  success: '#16A34A',
  danger: '#DC2626',
  radius: '12px',
  fontHeading:
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  fontBody:
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  backdrop: 'rgba(15, 17, 38, 0.55)',
};

/** Map an arbitrary partial theme onto the defaults. */
export function resolveTheme(partial?: Partial<BrandTheme>): BrandTheme {
  if (!partial) return DEFAULT_THEME;
  return { ...DEFAULT_THEME, ...partial };
}

/** Serialize a theme into the CSS custom properties the stylesheet expects. */
export function themeToCssVars(theme: BrandTheme): React.CSSProperties {
  return {
    '--crxpay-accent': theme.accent,
    '--crxpay-accent-foreground': theme.accentForeground,
    '--crxpay-text': theme.text,
    '--crxpay-text-muted': theme.textMuted,
    '--crxpay-text-faint': theme.textFaint,
    '--crxpay-surface': theme.surface,
    '--crxpay-surface-muted': theme.surfaceMuted,
    '--crxpay-border': theme.border,
    '--crxpay-border-active': theme.borderActive,
    '--crxpay-success': theme.success,
    '--crxpay-danger': theme.danger,
    '--crxpay-radius': theme.radius,
    '--crxpay-font-heading': theme.fontHeading,
    '--crxpay-font-body': theme.fontBody,
    '--crxpay-backdrop': theme.backdrop,
  } as React.CSSProperties;
}
