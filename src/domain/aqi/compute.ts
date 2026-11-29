import { POLLUTANT_IDS, type PollutantId } from '../pollutants.js';
import { categoryFor, subIndex, type AqiCategory, type AqiScale } from './scales.js';

/** Hourly pollutant concentrations in µg/m³, aligned with `time` (unix seconds). */
export interface PollutantSeries {
  readonly time: readonly number[];
  readonly values: Readonly<Record<PollutantId, readonly (number | null)[]>>;
}

export interface AqiReading {
  aqi: number;
  category: AqiCategory;
  /** The pollutant with the highest sub-index: it sets the AQI. */
  dominant: PollutantId;
  subIndices: Partial<Record<PollutantId, number>>;
  /** Averaged concentrations (µg/m³) used for each sub-index. */
  averages: Partial<Record<PollutantId, number>>;
}

/**
 * Mean of the `windowHours` values ending at `endIndex` (inclusive).
 * Needs at least `minCoverage` of the window to be present, the usual rule for
 * regulatory averages, otherwise returns null.
 */
export function trailingMean(
  values: readonly (number | null)[],
  endIndex: number,
  windowHours: number,
  minCoverage = 0.75,
): number | null {
  if (endIndex < 0 || endIndex >= values.length || windowHours < 1) return null;
  const start = Math.max(0, endIndex - windowHours + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= endIndex; i += 1) {
    const value = values[i];
    if (value !== null && value !== undefined && Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count >= Math.ceil(windowHours * minCoverage) ? sum / count : null;
}

/**
 * - `official`: each pollutant averaged over the window its scale defines (24 h for
 *   particles). This is the headline AQI that agencies publish.
 * - `hourly`: the same tables applied to that hour's concentrations. Smoother averages
 *   hide the daily cycle, so this is what the forecast and timing advice use.
 */
export type AveragingMode = 'official' | 'hourly';

/** Computes the AQI for the hour at `index`. */
export function readingAt(
  scale: AqiScale,
  series: PollutantSeries,
  index: number,
  mode: AveragingMode = 'official',
): AqiReading | null {
  const subIndices: Partial<Record<PollutantId, number>> = {};
  const averages: Partial<Record<PollutantId, number>> = {};
  let dominant: PollutantId | null = null;
  let highest = -1;

  for (const id of POLLUTANT_IDS) {
    const rule = scale.rules[id];
    const window = mode === 'official' ? rule.averagingHours : 1;
    const average = trailingMean(series.values[id], index, window);
    const value = subIndex(rule, average);
    if (average === null || value === null) continue;
    averages[id] = average;
    subIndices[id] = value;
    if (value > highest) {
      highest = value;
      dominant = id;
    }
  }

  // Both scales require a particulate reading for a valid index.
  const hasParticulates = subIndices.pm2_5 !== undefined || subIndices.pm10 !== undefined;
  if (dominant === null || !hasParticulates) return null;

  return { aqi: highest, category: categoryFor(scale, highest), dominant, subIndices, averages };
}

/** AQI for every hour of the series (null where data is insufficient). */
export function aqiSeries(
  scale: AqiScale,
  series: PollutantSeries,
  mode: AveragingMode = 'official',
): (number | null)[] {
  return series.time.map((_, index) => readingAt(scale, series, index, mode)?.aqi ?? null);
}
