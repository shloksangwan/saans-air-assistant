import type { SeverityLevel } from './aqi/scales.js';

/**
 * "Make the air visible": one severity value drives the whole look of the page.
 * Colours are fixed per band (so contrast can be tested); haze, particles, skyline
 * visibility and type weight move continuously within and across bands.
 */

export interface AtmospherePalette {
  /** Sky gradient, zenith to horizon. */
  skyTop: string;
  skyHorizon: string;
  /** Text drawn directly on the sky (the hero). */
  skyInk: string;
  /** Page surface below the sky, where all reading happens. */
  ground: string;
  /** Slightly raised surface: form fields, the selected state, the chart plot. */
  raised: string;
  ink: string;
  inkMuted: string;
  accent: string;
  /** Text placed on an accent-coloured fill. */
  onAccent: string;
  /** Particle colour, "r g b". */
  particle: string;
  /** Sun disc colour. */
  sun: string;
  /** Skyline silhouettes, far to near. */
  skyline: readonly [string, string, string];
}

export const PALETTES: Readonly<Record<SeverityLevel, AtmospherePalette>> = {
  0: {
    skyTop: '#7fb6e3',
    skyHorizon: '#e6f2f9',
    skyInk: '#0d2231',
    ground: '#f5f8f9',
    raised: '#ffffff',
    ink: '#0d2231',
    inkMuted: '#3d5566',
    accent: '#155e85',
    onAccent: '#ffffff',
    particle: '255 255 255',
    sun: '#fff6d8',
    skyline: ['#a9c6dc', '#7f9fb8', '#4f6e86'],
  },
  1: {
    skyTop: '#a8c3d6',
    skyHorizon: '#efebd6',
    skyInk: '#1d2420',
    ground: '#f6f5ef',
    raised: '#fffefa',
    ink: '#1d2420',
    inkMuted: '#4b554f',
    accent: '#3d5c20',
    onAccent: '#ffffff',
    particle: '250 244 222',
    sun: '#fff0c4',
    skyline: ['#bcc3b8', '#929c8f', '#5e6a5c'],
  },
  2: {
    skyTop: '#c3bc9c',
    skyHorizon: '#eadcb6',
    skyInk: '#272116',
    ground: '#f3efe3',
    raised: '#fbf8ef',
    ink: '#272116',
    inkMuted: '#574e3c',
    accent: '#7a4c0c',
    onAccent: '#ffffff',
    particle: '236 220 180',
    sun: '#ffe3a1',
    skyline: ['#cdbf98', '#a79870', '#6f6448'],
  },
  3: {
    skyTop: '#a98463',
    skyHorizon: '#d6b48a',
    skyInk: '#24170c',
    ground: '#efe6d9',
    raised: '#f8f2e9',
    ink: '#2a1c11',
    inkMuted: '#5b4734',
    accent: '#8c3a10',
    onAccent: '#ffffff',
    particle: '214 180 140',
    sun: '#f6c27d',
    skyline: ['#c2a07c', '#97775a', '#5e4836'],
  },
  4: {
    skyTop: '#574339',
    skyHorizon: '#7a5d4b',
    skyInk: '#f7eee6',
    ground: '#e6ddd3',
    raised: '#f1eae2',
    ink: '#22150e',
    inkMuted: '#54412f',
    accent: '#842a1c',
    onAccent: '#ffffff',
    particle: '176 140 112',
    sun: '#e08a55',
    skyline: ['#8f735f', '#6f5646', '#46352a'],
  },
  5: {
    skyTop: '#1f1716',
    skyHorizon: '#4a362e',
    skyInk: '#f3e8de',
    ground: '#2a2120',
    raised: '#362b28',
    ink: '#f3e8de',
    inkMuted: '#cfbcad',
    accent: '#f2bd7a',
    onAccent: '#2a1a0c',
    particle: '120 96 84',
    sun: '#b4562c',
    skyline: ['#4a3a32', '#3a2d27', '#271d19'],
  },
};

export interface AtmosphereState {
  level: SeverityLevel;
  palette: AtmospherePalette;
  /** 0–1 opacity of the haze veil over the sky. */
  haze: number;
  /** Particles per 10,000 px² of sky. */
  particleDensity: number;
  /** Pixels per second the particles drift. */
  particleSpeed: number;
  /** 0–1 opacity of each skyline layer, far to near: distant buildings vanish first. */
  skylineVisibility: readonly [number, number, number];
  /** 0–1 brightness of the sun's glow. */
  sunGlow: number;
  /** Variable-font axes for the AQI numeral: thin and wide when clean, heavy and condensed when not. */
  numeralWeight: number;
  numeralWidth: number;
}

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const round = (value: number, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;

export function atmosphereFor(level: SeverityLevel, severity: number): AtmosphereState {
  const s = clamp(severity);
  return {
    level,
    palette: PALETTES[level],
    haze: round(clamp(s ** 1.2 * 0.85)),
    particleDensity: round(0.08 + s ** 1.5 * 3.2),
    particleSpeed: round(14 - s * 9),
    skylineVisibility: [
      round(clamp(1 - s * 1.9)),
      round(clamp(1 - (s - 0.2) * 1.5)),
      round(clamp(1 - (s - 0.55) * 1.2, 0.4)),
    ],
    sunGlow: round(clamp(1 - s * 1.3)),
    numeralWeight: Math.round(220 + s * 580),
    numeralWidth: Math.round(100 - s * 25),
  };
}
