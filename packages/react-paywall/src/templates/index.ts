/**
 * Built-in paywall templates.
 *
 * Each template is a hand-rolled `PaywallConfig` covering one extension
 * archetype (game shop, AI tool, productivity SaaS, …). Templates are
 * frozen JSON — once seeded into the dashboard they live as draft
 * paywalls the developer customizes.
 *
 * Categories:
 *   🎮 games       — pixel-shop, casino-glow, battle-pass
 *   📱 mobile      — (see trial-first)
 *   💼 productivity — linear-minimal
 *   🤖 ai          — ai-credits
 *   🔒 privacy     — privacy-trust
 *   ⚖️ compliance  — cws-compliant
 *   🎯 trial-led   — trial-first (cross-category)
 */
import type { PaywallConfig, PaywallTemplateId } from '@crxpay/types';

export interface TemplateMeta {
  id: PaywallTemplateId;
  name: string;
  category: 'games' | 'productivity' | 'ai' | 'privacy' | 'compliance' | 'mobile';
  /** Short pitch for the templates gallery card. */
  tagline: string;
  /** Hex used for the gallery card's preview tint. */
  swatch: string;
}

export interface Template {
  meta: TemplateMeta;
  /** Returns a fresh PaywallConfig object — callers may mutate, so we don't
   *  share a frozen reference across consumers. */
  build(name?: string): PaywallConfig;
}

// ──────────────────────────────────────────────────────────────────────────
// PIXEL SHOP — game theme, scanlines, pixel display font
// ──────────────────────────────────────────────────────────────────────────

const pixelShop: Template = {
  meta: {
    id: 'pixel-shop',
    name: 'Pixel Shop',
    category: 'games',
    tagline: 'Retro 8-bit shop window for pixel-art extension games. Coins, scanlines, arcade type.',
    swatch: '#F25A5A',
  },
  build: (name = 'Pixel Shop') => ({
    schemaVersion: 1,
    name,
    templateId: 'pixel-shop',
    surface: 'extension-popup',
    theme: {
      accent: '#F25A5A',
      accentForeground: '#FFF6E1',
      text: '#FFF6E1',
      textMuted: '#C9C5B5',
      textFaint: '#7E7B6E',
      surface: '#0F0F1F',
      surfaceMuted: '#1A1A33',
      border: '#2A2A4D',
      borderActive: '#F25A5A',
      success: '#4ADE80',
      danger: '#F87171',
      radius: '4px',
      fontHeading: '"Press Start 2P", "VT323", ui-monospace, monospace',
      fontBody: 'ui-monospace, "SFMono-Regular", monospace',
      fontDisplay: '"Press Start 2P", monospace',
      backdrop: 'rgba(0,0,0,0.85)',
      pageBackground: 'linear-gradient(180deg, #0F0F1F 0%, #1A1A33 100%)',
      decoration: 'scanlines',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: 'INSERT COIN',
        headline: 'UNLOCK PRO',
        subheadline: 'Buy once, beat the level cap forever. No subscriptions.',
        useDisplayFont: true,
        badge: { label: 'NEW', tone: 'accent' },
      },
      {
        id: 'p', type: 'plans', layout: 'compact-list', ctaLabel: 'BUY NOW',
      },
      {
        id: 'f', type: 'features', columns: 2,
        items: [
          { icon: '🎮', title: 'Unlimited levels' },
          { icon: '⚔️', title: 'All weapons unlocked' },
          { icon: '👾', title: 'Cosmetic skins' },
          { icon: '💾', title: 'Cloud save' },
        ],
      },
      {
        id: 'c', type: 'cta', label: 'INSERT COIN', action: 'open-checkout',
      },
    ],
    policy: { refund: 'no-refunds', enforceCwsCompliance: false },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// CASINO GLOW — neon gradients, urgency badge, gold/purple
// ──────────────────────────────────────────────────────────────────────────

const casinoGlow: Template = {
  meta: {
    id: 'casino-glow',
    name: 'Casino Glow',
    category: 'games',
    tagline: 'Neon urgency for casual extension games. Big numbers, gold accents.',
    swatch: '#A855F7',
  },
  build: (name = 'Casino Glow') => ({
    schemaVersion: 1,
    name,
    templateId: 'casino-glow',
    surface: 'extension-overlay',
    theme: {
      accent: '#FBBF24',
      accentForeground: '#1F0F00',
      text: '#FFFFFF',
      textMuted: '#E9D5FF',
      textFaint: '#A78BFA',
      surface: '#1B0B33',
      surfaceMuted: '#2D1453',
      border: '#5B21B6',
      borderActive: '#FBBF24',
      success: '#34D399',
      danger: '#F472B6',
      radius: '14px',
      backdrop: 'rgba(0,0,0,0.8)',
      pageBackground: 'radial-gradient(circle at top, #5B21B6 0%, #1B0B33 70%)',
      decoration: 'starfield',
      fontHeading: '"Inter", system-ui, sans-serif',
      fontBody: '"Inter", system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: '🎰  LIMITED OFFER',
        headline: 'Become a VIP',
        subheadline: 'Unlock everything for the price of a coffee. Lifetime access included.',
        badge: { label: '50% OFF', tone: 'accent' },
      },
      { id: 'p', type: 'plans', layout: 'cards', ctaLabel: 'Claim VIP' },
      {
        id: 't', type: 'trust',
        title: 'Trusted by players',
        badges: [
          { kind: 'cancel-anytime', label: 'Cancel anytime' },
          { kind: 'ssl', label: 'Secure checkout' },
          { kind: 'refund', label: '14-day refund' },
        ],
      },
    ],
    policy: { refund: 'standard', enforceCwsCompliance: false },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// BATTLE PASS — tier ladder for season-based games
// ──────────────────────────────────────────────────────────────────────────

const battlePass: Template = {
  meta: {
    id: 'battle-pass',
    name: 'Battle Pass',
    category: 'games',
    tagline: 'Tier ladder for season-based games. Players climb, you sell.',
    swatch: '#0EA5E9',
  },
  build: (name = 'Battle Pass') => ({
    schemaVersion: 1,
    name,
    templateId: 'battle-pass',
    surface: 'extension-overlay',
    theme: {
      accent: '#0EA5E9',
      accentForeground: '#FFFFFF',
      text: '#0F172A',
      textMuted: '#475569',
      textFaint: '#94A3B8',
      surface: '#FFFFFF',
      surfaceMuted: '#F1F5F9',
      border: '#E2E8F0',
      borderActive: '#0EA5E9',
      success: '#10B981',
      danger: '#EF4444',
      radius: '14px',
      backdrop: 'rgba(15,23,42,0.6)',
      fontHeading: '"Inter", system-ui, sans-serif',
      fontBody: '"Inter", system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: 'SEASON 3 — STORM RISING',
        headline: 'Climb the ranks',
        subheadline: 'Unlock 100+ rewards across the season pass. New tiers drop every week.',
      },
      { id: 'p', type: 'plans', layout: 'tier-ladder', ctaLabel: 'Claim pass' },
      {
        id: 'cg', type: 'cosmetic-grid',
        title: 'Tier rewards preview',
        items: [
          { name: 'Storm Cape', rarity: 'epic' },
          { name: 'Bolt Strike', rarity: 'rare' },
          { name: 'Thunder Mount', rarity: 'legendary' },
          { name: 'Wind Glyph', rarity: 'common' },
          { name: 'Sky Shard', rarity: 'rare' },
          { name: 'Tempest Cloak', rarity: 'legendary' },
        ],
      },
    ],
    policy: { refund: 'standard', enforceCwsCompliance: true, termsUrl: undefined, privacyUrl: undefined },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// LINEAR MINIMAL — productivity / SaaS
// ──────────────────────────────────────────────────────────────────────────

const linearMinimal: Template = {
  meta: {
    id: 'linear-minimal',
    name: 'Linear Minimal',
    category: 'productivity',
    tagline: 'Clean SaaS aesthetic. Single hero, three plans, room to breathe.',
    swatch: '#5C70D6',
  },
  build: (name = 'Linear Minimal') => ({
    schemaVersion: 1,
    name,
    templateId: 'linear-minimal',
    surface: 'web',
    theme: {
      accent: '#5C70D6',
      accentForeground: '#FFFFFF',
      text: '#1F1F47',
      textMuted: '#6B7280',
      textFaint: '#9CA3AF',
      surface: '#FFFFFF',
      surfaceMuted: '#FAFBFC',
      border: '#EEF0F5',
      borderActive: '#5C70D6',
      success: '#16A34A',
      danger: '#DC2626',
      radius: '12px',
      backdrop: 'rgba(15,17,38,0.55)',
      fontHeading: '"Inter", system-ui, sans-serif',
      fontBody: '"Inter", system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: 'Pricing',
        headline: 'Built for teams that ship',
        subheadline: 'Start free. Upgrade when your team needs more. Cancel anytime.',
      },
      { id: 'p', type: 'plans', layout: 'cards' },
      {
        id: 'f', type: 'features', columns: 3,
        items: [
          { icon: '⚡', title: 'Fast', description: 'Sub-second response on every action.' },
          { icon: '🔒', title: 'Secure', description: 'SOC2-style controls, encryption at rest.' },
          { icon: '🎯', title: 'Focused', description: 'No bloat. Every feature earns its place.' },
        ],
      },
    ],
    policy: { refund: 'standard', enforceCwsCompliance: true },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// TRIAL FIRST — conversion-focused
// ──────────────────────────────────────────────────────────────────────────

const trialFirst: Template = {
  meta: {
    id: 'trial-first',
    name: 'Trial First',
    category: 'mobile',
    tagline: 'Big "Start free trial" CTA, social proof, FAQ. Maximum conversion.',
    swatch: '#10B981',
  },
  build: (name = 'Trial First') => ({
    schemaVersion: 1,
    name,
    templateId: 'trial-first',
    surface: 'extension-overlay',
    theme: {
      accent: '#10B981',
      accentForeground: '#FFFFFF',
      text: '#0F2A21',
      textMuted: '#3F6B5C',
      textFaint: '#86A99B',
      surface: '#FFFFFF',
      surfaceMuted: '#F0FDF4',
      border: '#BBF7D0',
      borderActive: '#10B981',
      success: '#10B981',
      danger: '#DC2626',
      radius: '16px',
      backdrop: 'rgba(15,42,33,0.55)',
      fontHeading: '"Inter", system-ui, sans-serif',
      fontBody: '"Inter", system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: '7 DAYS FREE',
        headline: 'Try it. No card required.',
        subheadline: 'Full access for a week. We’ll remind you 3 days before it ends.',
      },
      { id: 'p', type: 'plans', layout: 'cards', ctaLabel: 'Start free trial' },
      {
        id: 'tt', type: 'testimonials', layout: 'grid',
        title: 'What people say',
        quotes: [
          { body: 'Saved me hours every week. The kind of thing you don’t go back from.', author: 'Maya P.', role: 'Designer' },
          { body: 'I converted from the free trial on day 2. No regrets.', author: 'Jordan K.', role: 'Engineer' },
        ],
      },
      {
        id: 'fq', type: 'faq',
        title: 'Common questions',
        items: [
          { q: 'Will I be charged after the trial?', a: 'Only if you choose a paid plan. We don’t collect a card up front.' },
          { q: 'Can I cancel anytime?', a: 'Yes. One click, no email, no “retention specialist”.' },
          { q: 'What happens to my data if I leave?', a: 'It stays available for 30 days, then we delete it. You can export at any time.' },
        ],
      },
      {
        id: 'tr', type: 'trust',
        badges: [
          { kind: 'refund', label: '14-day refund' },
          { kind: 'cancel-anytime', label: 'Cancel anytime' },
          { kind: 'no-data', label: 'No data sold' },
        ],
      },
    ],
    policy: { refund: 'standard', enforceCwsCompliance: true },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// AI CREDITS — generations counter, model picker
// ──────────────────────────────────────────────────────────────────────────

const aiCredits: Template = {
  meta: {
    id: 'ai-credits',
    name: 'AI Credits',
    category: 'ai',
    tagline: 'For ChatGPT/Claude wrappers. Generations counter, model tiers.',
    swatch: '#7C3AED',
  },
  build: (name = 'AI Credits') => ({
    schemaVersion: 1,
    name,
    templateId: 'ai-credits',
    surface: 'extension-overlay',
    theme: {
      accent: '#7C3AED',
      accentForeground: '#FFFFFF',
      text: '#1A1A2E',
      textMuted: '#6B7280',
      textFaint: '#9CA3AF',
      surface: '#FFFFFF',
      surfaceMuted: '#FAFBFF',
      border: '#E9E5FF',
      borderActive: '#7C3AED',
      success: '#10B981',
      danger: '#DC2626',
      radius: '12px',
      backdrop: 'rgba(31,17,71,0.55)',
      fontHeading: '"Inter", system-ui, sans-serif',
      fontBody: '"Inter", system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: '20 free generations / day',
        headline: 'Unlock unlimited AI',
        subheadline: 'GPT-4, Claude, image gen. One subscription covers them all.',
      },
      { id: 'p', type: 'plans', layout: 'cards' },
      {
        id: 'cm', type: 'comparison',
        title: 'Free vs Pro',
        columns: ['Free', 'Pro'],
        rows: [
          { feature: 'Generations / day', values: ['20', 'Unlimited'] },
          { feature: 'GPT-4 access',     values: [false, true] },
          { feature: 'Claude access',     values: [false, true] },
          { feature: 'Image generation', values: [false, true] },
          { feature: 'Priority queue',   values: [false, true] },
          { feature: 'Export history',   values: [false, true] },
        ],
      },
      {
        id: 'f', type: 'features', columns: 2,
        items: [
          { icon: '⚡', title: 'Latest models', description: 'Always on the newest GPT and Claude.' },
          { icon: '💾', title: 'Save your chats', description: 'Searchable history, exportable any time.' },
        ],
      },
    ],
    policy: { refund: 'standard', enforceCwsCompliance: true },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// PRIVACY TRUST — VPNs, password managers, ad-blockers
// ──────────────────────────────────────────────────────────────────────────

const privacyTrust: Template = {
  meta: {
    id: 'privacy-trust',
    name: 'Privacy Trust',
    category: 'privacy',
    tagline: 'Heavy on trust signals. Encryption, no-data, lifetime payment options.',
    swatch: '#0F766E',
  },
  build: (name = 'Privacy Trust') => ({
    schemaVersion: 1,
    name,
    templateId: 'privacy-trust',
    surface: 'web',
    theme: {
      accent: '#0F766E',
      accentForeground: '#FFFFFF',
      text: '#042F2E',
      textMuted: '#3F6B66',
      textFaint: '#86A099',
      surface: '#FFFFFF',
      surfaceMuted: '#F0FDFA',
      border: '#A7F3D0',
      borderActive: '#0F766E',
      success: '#10B981',
      danger: '#DC2626',
      radius: '12px',
      backdrop: 'rgba(4,47,46,0.55)',
      fontHeading: '"Inter", system-ui, sans-serif',
      fontBody: '"Inter", system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        eyebrow: 'PRIVATE BY DEFAULT',
        headline: 'No tracking. No data sales. No catch.',
        subheadline: 'Pay once. Keep forever. Or subscribe — your call.',
      },
      {
        id: 't', type: 'trust',
        title: 'What you actually get',
        badges: [
          { kind: 'no-data', label: 'No data harvesting' },
          { kind: 'ssl', label: 'End-to-end encryption' },
          { kind: 'refund', label: '30-day refund' },
          { kind: 'cancel-anytime', label: 'Cancel any time' },
        ],
      },
      { id: 'p', type: 'plans', layout: 'cards' },
      {
        id: 'fq', type: 'faq',
        title: 'How we keep your data private',
        items: [
          { q: 'What data do you store about me?', a: 'Only the email tied to your subscription. Nothing else leaves your browser.' },
          { q: 'Do you sell data to anyone?', a: 'Never. We make money from subscriptions, not surveillance.' },
          { q: 'Can I get a refund?', a: 'Yes — within 30 days, no questions asked. Email support@.' },
        ],
      },
    ],
    policy: { refund: { custom: '30-day money-back guarantee, no questions asked.' }, enforceCwsCompliance: true },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// CWS COMPLIANT — minimal, all required disclosures
// ──────────────────────────────────────────────────────────────────────────

const cwsCompliant: Template = {
  meta: {
    id: 'cws-compliant',
    name: 'CWS-Compliant Minimal',
    category: 'compliance',
    tagline: 'Bare-bones layout that checks every Chrome Web Store policy box.',
    swatch: '#1F2937',
  },
  build: (name = 'CWS-Compliant Minimal') => ({
    schemaVersion: 1,
    name,
    templateId: 'cws-compliant',
    surface: 'extension-popup',
    theme: {
      accent: '#1F2937',
      accentForeground: '#FFFFFF',
      text: '#1F2937',
      textMuted: '#6B7280',
      textFaint: '#9CA3AF',
      surface: '#FFFFFF',
      surfaceMuted: '#F9FAFB',
      border: '#E5E7EB',
      borderActive: '#1F2937',
      success: '#16A34A',
      danger: '#DC2626',
      radius: '8px',
      backdrop: 'rgba(31,41,55,0.55)',
      fontHeading: 'system-ui, sans-serif',
      fontBody: 'system-ui, sans-serif',
    },
    blocks: [
      {
        id: 'h', type: 'hero',
        headline: 'Upgrade to Pro',
        subheadline: 'Pricing, billing terms, and refund policy below.',
      },
      { id: 'p', type: 'plans', layout: 'cards' },
      {
        id: 'fq', type: 'faq',
        title: 'Billing & refund details',
        items: [
          { q: 'How will I be billed?', a: 'You’ll be charged at the start of each billing period (monthly or yearly). Auto-renews until you cancel.' },
          { q: 'How do I cancel?', a: 'From the billing portal at any time. No phone call, no email loop.' },
          { q: 'Are refunds available?', a: 'Yes — within 14 days of purchase, contact support@ for a full refund.' },
          { q: 'Where can I read the terms?', a: 'See the Terms and Privacy links in the footer.' },
        ],
      },
    ],
    policy: { refund: 'standard', enforceCwsCompliance: true, termsUrl: 'https://example.com/terms', privacyUrl: 'https://example.com/privacy' },
  }),
};

// ──────────────────────────────────────────────────────────────────────────
// Registry
// ──────────────────────────────────────────────────────────────────────────

export const TEMPLATES: Template[] = [
  pixelShop, casinoGlow, battlePass, linearMinimal, trialFirst,
  aiCredits, privacyTrust, cwsCompliant,
];

export const TEMPLATES_BY_ID: Record<PaywallTemplateId, Template> = TEMPLATES.reduce((acc, t) => {
  acc[t.meta.id] = t;
  return acc;
}, {} as Record<PaywallTemplateId, Template>);

export function getTemplate(id: PaywallTemplateId): Template | undefined {
  return TEMPLATES_BY_ID[id];
}
