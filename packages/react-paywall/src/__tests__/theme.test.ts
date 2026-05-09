import { describe, it, expect } from 'vitest';
import { DEFAULT_THEME, resolveTheme, themeToCssVars } from '../theme.js';

describe('theme', () => {
  it('returns defaults when no override given', () => {
    expect(resolveTheme()).toEqual(DEFAULT_THEME);
  });

  it('shallow-merges partial overrides', () => {
    const merged = resolveTheme({ accent: '#FF0000' });
    expect(merged.accent).toBe('#FF0000');
    expect(merged.text).toBe(DEFAULT_THEME.text);
  });

  it('emits the full set of CSS custom properties', () => {
    const vars = themeToCssVars(DEFAULT_THEME) as Record<string, string>;
    // Spot-check a handful — the contract is "every BrandTheme key gets a var"
    expect(vars['--crxpay-accent']).toBe(DEFAULT_THEME.accent);
    expect(vars['--crxpay-text']).toBe(DEFAULT_THEME.text);
    expect(vars['--crxpay-radius']).toBe(DEFAULT_THEME.radius);
    expect(vars['--crxpay-backdrop']).toBe(DEFAULT_THEME.backdrop);
  });
});
