import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_HOUSEHOLD, type Household } from '../shared/household.js';
import { POLLUTANT_IDS, type PollutantId } from '../src/domain/pollutants.js';
import type { AirData, WeatherSeries } from '../src/domain/types.js';

export function loadFixture(name: string): unknown {
  const path = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

export const IST_OFFSET = 19_800;
/** 2026-11-27 00:00 IST, a fixed start so tests never depend on the clock. */
export const SERIES_START = Date.UTC(2026, 10, 26, 18, 30) / 1000;
export const HOURS = 144;

export interface SyntheticOptions {
  /** PM2.5 for each local hour of day (0–23), or a fixed value. */
  pm25?: number | ((localHour: number) => number);
  others?: Partial<Record<PollutantId, number>>;
  currentIndex?: number;
  weather?: WeatherSeries | null;
}

/** A six-day hourly series (2 past, 4 forecast) with a daily pattern, in India time. */
export function syntheticAirData(options: SyntheticOptions = {}): AirData {
  const time = Array.from({ length: HOURS }, (_, i) => SERIES_START + i * 3600);
  const pm25 = options.pm25 ?? 100;
  const values = Object.fromEntries(
    POLLUTANT_IDS.map((id) => {
      if (id === 'pm2_5') {
        return [id, time.map((_, i) => (typeof pm25 === 'number' ? pm25 : pm25(i % 24)))];
      }
      const fixed = options.others?.[id] ?? { pm10: 120, no2: 30, so2: 10, co: 800, o3: 30 }[id];
      return [id, time.map(() => fixed)];
    }),
  ) as Record<PollutantId, number[]>;
  const currentIndex = options.currentIndex ?? 52; // 04:00 on day three
  return {
    timeZone: 'Asia/Kolkata',
    utcOffsetSeconds: IST_OFFSET,
    currentTime: time[currentIndex]!,
    currentIndex,
    series: { time, values },
    weather: options.weather ?? null,
    fetchedAt: (time[currentIndex]! + 600) * 1000,
  };
}

/** Smoggy nights, cleaner afternoons: the typical north-Indian winter cycle. */
export function winterCycle(peak: number, trough: number) {
  return (hour: number) => (hour >= 12 && hour < 18 ? trough : peak);
}

export function household(overrides: Partial<Household> = {}): Household {
  return { ...DEFAULT_HOUSEHOLD, conditions: [...DEFAULT_HOUSEHOLD.conditions], ...overrides };
}
