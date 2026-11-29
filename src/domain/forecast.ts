import type { Trend } from '../../shared/assistant.js';
import type { WeatherSeries } from './types.js';

export const HOUR = 3600;

export interface TimedValue {
  /** Unix seconds. */
  time: number;
  value: number | null;
}

export interface TimeWindow {
  start: number;
  /** Exclusive end (unix seconds). */
  end: number;
  mean: number;
}

/** Local hour of day (0–23) for a unix time, given the place's UTC offset. */
export function localHour(time: number, utcOffsetSeconds: number): number {
  return new Date((time + utcOffsetSeconds) * 1000).getUTCHours();
}

/** Waking hours, when a family can actually act on advice (6 AM to 10 PM). */
export function isWakingHour(time: number, utcOffsetSeconds: number): boolean {
  const hour = localHour(time, utcOffsetSeconds);
  return hour >= 6 && hour < 22;
}

export interface WindowSearch {
  from: number;
  to: number;
  hours: number;
  pick: 'cleanest' | 'worst';
  isEligible?: (time: number) => boolean;
}

/**
 * Finds the contiguous block of `hours` hours between `from` and `to` with the lowest
 * (or highest) mean value. Every hour in the block must have data and be eligible.
 * Runs in O(n) with a sliding sum.
 */
export function findWindow(points: readonly TimedValue[], search: WindowSearch): TimeWindow | null {
  const { from, to, hours, pick, isEligible = () => true } = search;
  const candidates = points.filter((p) => p.time >= from && p.time < to);
  let best: TimeWindow | null = null;
  let runStart = 0;
  let sum = 0;

  for (const [i, point] of candidates.entries()) {
    const previous = candidates[i - 1];
    const contiguous = previous !== undefined && point.time - previous.time === HOUR;
    if (point.value === null || !isEligible(point.time)) {
      runStart = i + 1;
      sum = 0;
      continue;
    }
    if (!contiguous && i > runStart) {
      runStart = i;
      sum = 0;
    }
    sum += point.value;
    if (i - runStart + 1 > hours) {
      sum -= candidates[i - hours]?.value ?? 0;
    }
    if (i - runStart + 1 >= hours) {
      const mean = sum / hours;
      const better = best === null || (pick === 'cleanest' ? mean < best.mean : mean > best.mean);
      if (better) best = { start: point.time - (hours - 1) * HOUR, end: point.time + HOUR, mean };
    }
  }
  return best;
}

export function meanBetween(
  points: readonly TimedValue[],
  from: number,
  to: number,
): number | null {
  let sum = 0;
  let count = 0;
  for (const point of points) {
    if (point.time >= from && point.time < to && point.value !== null) {
      sum += point.value;
      count += 1;
    }
  }
  return count === 0 ? null : sum / count;
}

/** Compares the next 24 hours with the last 24 hours; ±10% counts as steady. */
export function trendOf(points: readonly TimedValue[], now: number): Trend {
  const past = meanBetween(points, now - 24 * HOUR, now);
  const next = meanBetween(points, now, now + 24 * HOUR);
  if (past === null || next === null || past === 0) return 'steady';
  const change = (next - past) / past;
  if (change <= -0.1) return 'improving';
  if (change >= 0.1) return 'worsening';
  return 'steady';
}

export interface DayRange {
  /** Unix seconds of local midnight. */
  dayStart: number;
  min: number;
  max: number;
  mean: number;
}

/** Min, max and mean per local calendar day, for days with data. */
export function dailyRanges(points: readonly TimedValue[], utcOffsetSeconds: number): DayRange[] {
  const days = new Map<number, number[]>();
  for (const point of points) {
    if (point.value === null) continue;
    const local = point.time + utcOffsetSeconds;
    const dayStart = local - (((local % 86_400) + 86_400) % 86_400) - utcOffsetSeconds;
    const bucket = days.get(dayStart) ?? [];
    bucket.push(point.value);
    days.set(dayStart, bucket);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a - b)
    .map(([dayStart, values]) => ({
      dayStart,
      min: Math.min(...values),
      max: Math.max(...values),
      mean: values.reduce((total, v) => total + v, 0) / values.length,
    }));
}

/** Thresholds for "stagnant" air: a shallow mixing layer and almost no wind. */
export const STAGNANT_BOUNDARY_LAYER_M = 300;
export const STAGNANT_WIND_KMH = 6;

/**
 * Hours (unix seconds) between `from` and `to` when the air is stagnant: the classic
 * winter inversion that traps smoke and exhaust close to the ground.
 */
export function stagnantHours(weather: WeatherSeries, from: number, to: number): number[] {
  const hours: number[] = [];
  weather.time.forEach((time, i) => {
    if (time < from || time >= to) return;
    const layer = weather.boundaryLayerM[i];
    const wind = weather.windKmh[i];
    if (layer === null || layer === undefined || wind === null || wind === undefined) return;
    if (layer < STAGNANT_BOUNDARY_LAYER_M && wind < STAGNANT_WIND_KMH) hours.push(time);
  });
  return hours;
}

/** Value of a series at the hour closest to (and not after) `time`. */
export function valueAt(points: readonly TimedValue[], time: number): number | null {
  let found: number | null = null;
  for (const point of points) {
    if (point.time > time) break;
    if (point.value !== null) found = point.value;
  }
  return found;
}
