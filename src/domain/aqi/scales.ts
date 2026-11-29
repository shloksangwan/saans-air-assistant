import type { PollutantId, ScaleId } from '../../../shared/assistant.js';

/**
 * Official AQI breakpoint tables.
 *
 * - US EPA AQI, including the PM2.5 revision of February 2024.
 * - India's National Air Quality Index (CPCB, 2014).
 *
 * Both turn a pollutant concentration into a sub-index with the same piecewise-linear
 * formula; the overall AQI is the highest sub-index.
 */

/** Severity shared by both scales: 0 = cleanest, 5 = worst. */
export type SeverityLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface Breakpoint {
  readonly cLow: number;
  readonly cHigh: number;
  readonly iLow: number;
  readonly iHigh: number;
}

export interface PollutantRule {
  /** Averaging window the scale defines for this pollutant. */
  readonly averagingHours: 1 | 8 | 24;
  /** Converts µg/m³ to the unit the breakpoints are written in. */
  readonly fromMicrograms: (ugm3: number) => number;
  /** Decimal places the concentration is truncated to before lookup (EPA practice). */
  readonly truncateTo?: number;
  readonly breakpoints: readonly Breakpoint[];
}

export interface AqiCategory {
  readonly level: SeverityLevel;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  /** Conventional colour for this band on the official scale. */
  readonly color: string;
}

export interface AqiScale {
  readonly id: ScaleId;
  readonly name: string;
  readonly authority: string;
  readonly max: number;
  /** Ordered from cleanest to worst; never empty. */
  readonly categories: readonly [AqiCategory, ...AqiCategory[]];
  readonly rules: Readonly<Record<PollutantId, PollutantRule>>;
}

/** Molar volume of an ideal gas at 25 °C and 1 atm, in litres. */
const MOLAR_VOLUME_L = 24.45;
const MOLECULAR_WEIGHT = { no2: 46.01, so2: 64.07, o3: 48.0, co: 28.01 } as const;

const toPpb = (molecularWeight: number) => (ugm3: number) =>
  (ugm3 * MOLAR_VOLUME_L) / molecularWeight;
const toPpm = (molecularWeight: number) => (ugm3: number) =>
  (ugm3 / 1000) * (MOLAR_VOLUME_L / molecularWeight);
const identity = (ugm3: number) => ugm3;
const toMilligrams = (ugm3: number) => ugm3 / 1000;

/** Shorthand for writing breakpoint tables as rows: [cLow, cHigh, iLow, iHigh]. */
function table(rows: readonly (readonly [number, number, number, number])[]): Breakpoint[] {
  return rows.map(([cLow, cHigh, iLow, iHigh]) => ({ cLow, cHigh, iLow, iHigh }));
}

export const US_EPA_SCALE: AqiScale = {
  id: 'us',
  name: 'US AQI',
  authority: 'US Environmental Protection Agency',
  max: 500,
  categories: [
    { level: 0, label: 'Good', min: 0, max: 50, color: '#3f9b4f' },
    { level: 1, label: 'Moderate', min: 51, max: 100, color: '#d9b520' },
    { level: 2, label: 'Unhealthy for sensitive groups', min: 101, max: 150, color: '#e07b21' },
    { level: 3, label: 'Unhealthy', min: 151, max: 200, color: '#cf3b2c' },
    { level: 4, label: 'Very unhealthy', min: 201, max: 300, color: '#8a3d8f' },
    { level: 5, label: 'Hazardous', min: 301, max: 500, color: '#7a1f2b' },
  ],
  rules: {
    pm2_5: {
      averagingHours: 24,
      fromMicrograms: identity,
      truncateTo: 1,
      breakpoints: table([
        [0.0, 9.0, 0, 50],
        [9.1, 35.4, 51, 100],
        [35.5, 55.4, 101, 150],
        [55.5, 125.4, 151, 200],
        [125.5, 225.4, 201, 300],
        [225.5, 325.4, 301, 500],
      ]),
    },
    pm10: {
      averagingHours: 24,
      fromMicrograms: identity,
      truncateTo: 0,
      breakpoints: table([
        [0, 54, 0, 50],
        [55, 154, 51, 100],
        [155, 254, 101, 150],
        [255, 354, 151, 200],
        [355, 424, 201, 300],
        [425, 604, 301, 500],
      ]),
    },
    o3: {
      averagingHours: 8,
      fromMicrograms: toPpb(MOLECULAR_WEIGHT.o3),
      truncateTo: 0,
      breakpoints: table([
        [0, 54, 0, 50],
        [55, 70, 51, 100],
        [71, 85, 101, 150],
        [86, 105, 151, 200],
        [106, 200, 201, 300],
      ]),
    },
    co: {
      averagingHours: 8,
      fromMicrograms: toPpm(MOLECULAR_WEIGHT.co),
      truncateTo: 1,
      breakpoints: table([
        [0.0, 4.4, 0, 50],
        [4.5, 9.4, 51, 100],
        [9.5, 12.4, 101, 150],
        [12.5, 15.4, 151, 200],
        [15.5, 30.4, 201, 300],
        [30.5, 50.4, 301, 500],
      ]),
    },
    no2: {
      averagingHours: 1,
      fromMicrograms: toPpb(MOLECULAR_WEIGHT.no2),
      truncateTo: 0,
      breakpoints: table([
        [0, 53, 0, 50],
        [54, 100, 51, 100],
        [101, 360, 101, 150],
        [361, 649, 151, 200],
        [650, 1249, 201, 300],
        [1250, 2049, 301, 500],
      ]),
    },
    so2: {
      averagingHours: 1,
      fromMicrograms: toPpb(MOLECULAR_WEIGHT.so2),
      truncateTo: 0,
      breakpoints: table([
        [0, 35, 0, 50],
        [36, 75, 51, 100],
        [76, 185, 101, 150],
        [186, 304, 151, 200],
        [305, 604, 201, 300],
        [605, 1004, 301, 500],
      ]),
    },
  },
};

/**
 * India's NAQI publishes contiguous bands. Values beyond the last published breakpoint
 * ("Severe", 401+) are extrapolated with the width of the band below, as the CPCB
 * calculator does, and capped at 500.
 */
export const INDIA_NAQI_SCALE: AqiScale = {
  id: 'in',
  name: 'India NAQI',
  authority: 'Central Pollution Control Board, India',
  max: 500,
  categories: [
    { level: 0, label: 'Good', min: 0, max: 50, color: '#3f9b4f' },
    { level: 1, label: 'Satisfactory', min: 51, max: 100, color: '#8fbf4a' },
    { level: 2, label: 'Moderate', min: 101, max: 200, color: '#d9b520' },
    { level: 3, label: 'Poor', min: 201, max: 300, color: '#e07b21' },
    { level: 4, label: 'Very poor', min: 301, max: 400, color: '#cf3b2c' },
    { level: 5, label: 'Severe', min: 401, max: 500, color: '#7a1f2b' },
  ],
  rules: {
    pm2_5: {
      averagingHours: 24,
      fromMicrograms: identity,
      breakpoints: table([
        [0, 30, 0, 50],
        [30, 60, 50, 100],
        [60, 90, 100, 200],
        [90, 120, 200, 300],
        [120, 250, 300, 400],
        [250, 380, 400, 500],
      ]),
    },
    pm10: {
      averagingHours: 24,
      fromMicrograms: identity,
      breakpoints: table([
        [0, 50, 0, 50],
        [50, 100, 50, 100],
        [100, 250, 100, 200],
        [250, 350, 200, 300],
        [350, 430, 300, 400],
        [430, 510, 400, 500],
      ]),
    },
    no2: {
      averagingHours: 24,
      fromMicrograms: identity,
      breakpoints: table([
        [0, 40, 0, 50],
        [40, 80, 50, 100],
        [80, 180, 100, 200],
        [180, 280, 200, 300],
        [280, 400, 300, 400],
        [400, 520, 400, 500],
      ]),
    },
    so2: {
      averagingHours: 24,
      fromMicrograms: identity,
      breakpoints: table([
        [0, 40, 0, 50],
        [40, 80, 50, 100],
        [80, 380, 100, 200],
        [380, 800, 200, 300],
        [800, 1600, 300, 400],
        [1600, 2400, 400, 500],
      ]),
    },
    co: {
      averagingHours: 8,
      fromMicrograms: toMilligrams,
      breakpoints: table([
        [0, 1, 0, 50],
        [1, 2, 50, 100],
        [2, 10, 100, 200],
        [10, 17, 200, 300],
        [17, 34, 300, 400],
        [34, 51, 400, 500],
      ]),
    },
    o3: {
      averagingHours: 8,
      fromMicrograms: identity,
      breakpoints: table([
        [0, 50, 0, 50],
        [50, 100, 50, 100],
        [100, 168, 100, 200],
        [168, 208, 200, 300],
        [208, 748, 300, 400],
        [748, 1288, 400, 500],
      ]),
    },
  },
};

export const SCALES: Readonly<Record<ScaleId, AqiScale>> = {
  us: US_EPA_SCALE,
  in: INDIA_NAQI_SCALE,
};

function truncate(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.floor(value * factor + 1e-9) / factor;
}

/**
 * Sub-index for one pollutant: I = (Ihi − Ilo) / (Chi − Clo) × (C − Clo) + Ilo.
 * Returns null for missing or negative concentrations; values above the table are
 * reported at the top of the scale.
 */
export function subIndex(rule: PollutantRule, concentrationUgm3: number | null): number | null {
  if (concentrationUgm3 === null || !Number.isFinite(concentrationUgm3) || concentrationUgm3 < 0) {
    return null;
  }
  const converted = rule.fromMicrograms(concentrationUgm3);
  const c = rule.truncateTo === undefined ? converted : truncate(converted, rule.truncateTo);
  const last = rule.breakpoints[rule.breakpoints.length - 1];
  if (!last) return null;
  if (c > last.cHigh) return last.iHigh;

  const band = rule.breakpoints.find((bp) => c <= bp.cHigh) ?? last;
  // With truncated tables a value can fall in the gap between two bands (e.g. 9.05 → 9.0).
  const clamped = Math.max(c, band.cLow);
  const index =
    ((band.iHigh - band.iLow) / (band.cHigh - band.cLow)) * (clamped - band.cLow) + band.iLow;
  return Math.round(index);
}

export function categoryFor(scale: AqiScale, aqi: number): AqiCategory {
  const rounded = Math.round(aqi);
  let match: AqiCategory = scale.categories[0];
  for (const category of scale.categories) {
    match = category;
    if (rounded <= category.max) break;
  }
  return match;
}

/**
 * Continuous severity from 0 (clean) to 1 (worst), used to drive the visuals.
 * It follows the category bands, so "Very poor" looks the same on either scale.
 */
export function severityOf(scale: AqiScale, aqi: number): number {
  const category = categoryFor(scale, aqi);
  const span = category.max - category.min + 1;
  const withinBand = Math.min(1, Math.max(0, (aqi - category.min) / span));
  return Math.min(1, (category.level + withinBand) / scale.categories.length);
}
