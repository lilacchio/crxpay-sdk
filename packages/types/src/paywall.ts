/**
 * Paywall config — the JSON the visual editor / templates / (future) AI all
 * emit, and the <Paywall config={…}/> renderer consumes.
 *
 * Why a single config schema for both editor + templates + future AI?
 *   • Templates are just frozen configs.
 *   • Editor reads/writes the same shape, so swapping between them is free.
 *   • AI generation produces this same shape (validated post-generation), so
 *     the renderer never sees a paywall it can't render.
 *
 * Why blocks are tagged unions instead of free-form children?
 *   • The constrained editor needs a closed set of building blocks to
 *     reorder/edit. Anything outside this list isn't editable.
 *   • The renderer can validate at the type level and bail per-block on bad
 *     data, instead of crashing the whole paywall.
 */

// ─── Theme ──────────────────────────────────────────────────────────────────
//
// PaywallTheme is a SUPERSET of the BrandTheme used by the standalone
// components. Extra fields (backgroundImage, decorations, fontDisplay) only
// apply when a block opts into them; default-rendered blocks fall back to
// the basic colour tokens — same as what react-paywall ships with.

export interface PaywallTheme {
  // Core colours
  accent: string;
  accentForeground: string;
  text: string;
  textMuted: string;
  textFaint: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderActive?: string;
  success?: string;
  danger?: string;

  // Optional richer surfaces — used by Pixel Shop, Casino Glow, etc.
  /** CSS background — gradient string or solid colour. Applies to the page
   *  wrapper instead of plain `surface` when set. */
  pageBackground?: string;
  /** Public URL of an image to render behind the paywall (R2 asset). */
  pageBackgroundImage?: string;
  /** Decorative effect layered on top of the page bg. */
  decoration?: 'none' | 'scanlines' | 'grain' | 'starfield' | 'dot-grid';

  // Typography
  /** Body + most copy. Defaults to system-ui stack. */
  fontBody?: string;
  /** Headlines + display copy (often a custom typeface for game themes). */
  fontHeading?: string;
  /** Pixel/Display font for arcade-style titles. Loaded by the host app. */
  fontDisplay?: string;

  // Geometry
  /** Default border-radius across cards / buttons. */
  radius?: string;
  /** Backdrop colour for modal mode. */
  backdrop?: string;
}

// ─── Blocks ─────────────────────────────────────────────────────────────────

export interface BlockBase {
  /** Stable id so the editor can reorder + diff blocks reliably. */
  id: string;
  /** Hide without deleting — useful for previewing variants. */
  hidden?: boolean;
}

export interface HeroBlock extends BlockBase {
  type: 'hero';
  /** Eyebrow above the headline. */
  eyebrow?: string;
  headline: string;
  subheadline?: string;
  /** Optional badge ("LIMITED · 30% OFF"). Renders to the right of headline. */
  badge?: { label: string; tone?: 'accent' | 'success' | 'danger' };
  /** Image asset URL — Pixel Shop coin, Battle Pass tier shield, etc. */
  imageUrl?: string;
  /** When true, headline uses fontDisplay if defined. Game themes opt in. */
  useDisplayFont?: boolean;
}

export interface PlansBlock extends BlockBase {
  type: 'plans';
  /** Reference to an offering; renderer hydrates packages from the SDK. */
  offeringIdentifier?: string;
  /** Visual treatment. */
  layout: 'cards' | 'tier-ladder' | 'compact-list';
  /** Override CTA copy on each card (e.g. "Choose plan", "Insert coin"). */
  ctaLabel?: string;
}

export interface FeaturesBlock extends BlockBase {
  type: 'features';
  title?: string;
  /** 1-3 columns; renderer wraps when narrow. */
  columns?: 1 | 2 | 3;
  items: Array<{
    /** Lucide icon name OR an asset URL. Pixel Shop uses tiny sprite assets. */
    icon?: string;
    title: string;
    description?: string;
  }>;
}

export interface TestimonialsBlock extends BlockBase {
  type: 'testimonials';
  title?: string;
  /** Displays as carousel when > 1, otherwise as a centered quote card. */
  layout: 'quote' | 'grid' | 'carousel';
  quotes: Array<{
    body: string;
    author: string;
    role?: string;
    avatarUrl?: string;
  }>;
}

export interface FaqBlock extends BlockBase {
  type: 'faq';
  title?: string;
  items: Array<{ q: string; a: string }>;
}

export interface ComparisonBlock extends BlockBase {
  type: 'comparison';
  title?: string;
  /** Column headers — usually "Free" + "Pro" + maybe "Team". */
  columns: string[];
  rows: Array<{
    feature: string;
    /** Per-column value: true (✓), false (—), or text ("3 / month"). */
    values: Array<boolean | string>;
  }>;
}

export interface TrustBlock extends BlockBase {
  type: 'trust';
  title?: string;
  badges: Array<{
    /** Pre-baked icon set + freeform label. */
    kind: 'ssl' | 'pci' | 'refund' | 'no-data' | 'cancel-anytime' | 'custom';
    label: string;
  }>;
}

export interface CtaBlock extends BlockBase {
  type: 'cta';
  /** Big standalone CTA. Usually mid-page or footer. */
  label: string;
  /** Default action 'open-checkout' opens the recommended package; a priceId
   *  pins it to one. 'open-paywall' opens PaywallModal (rare from inside). */
  action?: 'open-checkout' | 'open-paywall';
  priceId?: string;
}

export interface CosmeticGridBlock extends BlockBase {
  type: 'cosmetic-grid';
  title?: string;
  /** Game cosmetic-shop style: 2x3 grid of items locked behind a single CTA. */
  items: Array<{
    name: string;
    imageUrl?: string;
    rarity?: 'common' | 'rare' | 'epic' | 'legendary';
  }>;
}

export type PaywallBlock =
  | HeroBlock
  | PlansBlock
  | FeaturesBlock
  | TestimonialsBlock
  | FaqBlock
  | ComparisonBlock
  | TrustBlock
  | CtaBlock
  | CosmeticGridBlock;

export type PaywallBlockType = PaywallBlock['type'];

// ─── CWS compliance ────────────────────────────────────────────────────────

export interface PaywallPolicy {
  /** Refund policy text or pre-baked option. Required by Chrome Web Store. */
  refund: 'standard' | 'no-refunds' | { custom: string };
  /** URL to terms of service. */
  termsUrl?: string;
  /** URL to privacy policy. */
  privacyUrl?: string;
  /** When true, renderer auto-injects required disclosures into the footer. */
  enforceCwsCompliance?: boolean;
}

// ─── Top-level config ──────────────────────────────────────────────────────

/** Stable identifiers for the templates we ship in v1. */
export type PaywallTemplateId =
  | 'pixel-shop'
  | 'casino-glow'
  | 'battle-pass'
  | 'linear-minimal'
  | 'trial-first'
  | 'ai-credits'
  | 'privacy-trust'
  | 'cws-compliant';

/** Where this paywall is meant to render. The visual editor uses this to
 *  show the right preview frame (320px popup vs 600px web vs 1200px overlay). */
export type PaywallSurface = 'extension-popup' | 'extension-overlay' | 'web';

export interface PaywallConfig {
  /** Schema version — bump when introducing breaking shape changes. The
   *  renderer rejects configs whose version it doesn't know. */
  schemaVersion: 1;

  /** Display name in the dashboard ("Holiday Sale 2026"). */
  name: string;

  /** Originating template, when applicable. Useful to suggest theme presets. */
  templateId?: PaywallTemplateId;

  surface: PaywallSurface;
  theme: PaywallTheme;
  blocks: PaywallBlock[];
  policy: PaywallPolicy;

  /** Behaviour overrides — checkout success/cancel URLs, modal title, etc. */
  behaviour?: {
    modalTitle?: string;
    modalSubtitle?: string;
    successUrl?: string;
    cancelUrl?: string;
  };
}

/** Stored alongside config in D1 — drives the dashboard list view. */
export interface PaywallRecord {
  id: string;
  extensionId: string;
  config: PaywallConfig;
  status: 'draft' | 'published';
  /** Monotonic version counter — increments on publish. */
  version: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}
