import { describe, expect, it } from 'vitest';
import type { SeverityLevel } from '../../src/domain/aqi/scales.js';
import { PALETTES, atmosphereFor } from '../../src/domain/atmosphere.js';
import { contrastRatio, hexToRgb } from '../../src/domain/color.js';
import { DEFAULT_HOUSEHOLD, sanitizeHousehold } from '../../shared/household.js';

const LEVELS: SeverityLevel[] = [0, 1, 2, 3, 4, 5];
const AA_TEXT = 4.5;

describe('atmosphere palettes stay readable at every pollution level', () => {
  it.each(LEVELS)('level %i meets WCAG AA for text', (level) => {
    const p = PALETTES[level];
    for (const surface of [p.ground, p.raised]) {
      expect(contrastRatio(p.ink, surface)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(p.inkMuted, surface)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(contrastRatio(p.accent, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    }
    expect(contrastRatio(p.onAccent, p.accent)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(LEVELS)('level %i keeps hero text readable across the whole sky gradient', (level) => {
    const p = PALETTES[level];
    expect(contrastRatio(p.skyInk, p.skyTop)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(p.skyInk, p.skyHorizon)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

describe('atmosphereFor', () => {
  it('thickens haze and particles and hides the skyline as severity rises', () => {
    const clean = atmosphereFor(0, 0);
    const severe = atmosphereFor(5, 1);
    expect(severe.haze).toBeGreaterThan(clean.haze);
    expect(severe.particleDensity).toBeGreaterThan(clean.particleDensity);
    expect(severe.skylineVisibility[0]).toBeLessThan(clean.skylineVisibility[0]);
    expect(severe.numeralWeight).toBeGreaterThan(clean.numeralWeight);
    expect(severe.numeralWidth).toBeLessThan(clean.numeralWidth);
  });

  it('hides distant buildings before near ones', () => {
    const state = atmosphereFor(3, 0.6);
    const [far, mid, near] = state.skylineVisibility;
    expect(far).toBeLessThanOrEqual(mid);
    expect(mid).toBeLessThanOrEqual(near);
    expect(near).toBeGreaterThanOrEqual(0.4);
  });

  it('keeps variable-font axes inside the font’s range', () => {
    for (const s of [0, 0.5, 1, 2, -1]) {
      const state = atmosphereFor(0, s);
      expect(state.numeralWeight).toBeGreaterThanOrEqual(200);
      expect(state.numeralWeight).toBeLessThanOrEqual(800);
      expect(state.numeralWidth).toBeGreaterThanOrEqual(75);
      expect(state.numeralWidth).toBeLessThanOrEqual(100);
    }
  });
});

describe('colour helpers', () => {
  it('parses hex and computes known contrast ratios', () => {
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
    expect(() => hexToRgb('red')).toThrow();
  });
});

describe('sanitizeHousehold', () => {
  it('falls back to defaults for garbage', () => {
    expect(sanitizeHousehold('nope')).toEqual(DEFAULT_HOUSEHOLD);
  });

  it('clamps counts and distance and drops unknown values', () => {
    const result = sanitizeHousehold({
      adults: 99,
      children: -3,
      elderly: 1.6,
      commuteKm: 1e6,
      commute: 'teleport',
      conditions: ['asthma', 'asthma', 'werewolf'],
      extra: '<script>',
    });
    expect(result).toMatchObject({
      adults: 12,
      children: 0,
      elderly: 2,
      commuteKm: 100,
      commute: DEFAULT_HOUSEHOLD.commute,
    });
    expect(result.conditions).toEqual(['asthma']);
    expect(result).not.toHaveProperty('extra');
  });

  it('always keeps at least one person', () => {
    expect(sanitizeHousehold({ adults: 0, children: 0, elderly: 0 }).adults).toBe(1);
  });
});
