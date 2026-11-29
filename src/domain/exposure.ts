import type { CommuteMode, Household } from '../../shared/household.js';

/**
 * Exposure model: inhaled dose = concentration × breathing rate × time × microenvironment factor.
 * Every constant below is an assumption, documented in the README with its source.
 */

/** Breathing rates in m³/hour for an adult (US EPA Exposure Factors Handbook, 2011, ch. 6). */
export const BREATHING_RATE_M3_PER_HOUR = {
  sleep: 0.3,
  rest: 0.4,
  light: 0.7,
  moderate: 1.6,
  vigorous: 3.0,
} as const;
export type ActivityLevel = keyof typeof BREATHING_RATE_M3_PER_HOUR;

/** Typical air breathed per day in m³ (same handbook). */
export const DAILY_AIR_M3 = { adult: 15.2, child: 12.0, elderly: 12.2 } as const;

/**
 * Indoor/outdoor and in-transit ratios of PM2.5 relative to the outdoor reading.
 * Indoor values from infiltration studies in Indian homes; in-transit values follow
 * commuter-exposure studies in Delhi (e.g. Goel et al., 2015), where auto-rickshaw and
 * roadside exposure were highest and metro and closed-window car exposure lowest.
 */
export const MICROENVIRONMENT_FACTOR = {
  outdoors: 1.0,
  roadside: 1.3,
  quietStreet: 1.0,
  indoorsWindowsOpen: 0.9,
  /** Windows shut, but typical leaky frames. */
  indoorsClosed: 0.8,
  /** Windows shut and gaps taped or blocked. */
  indoorsSealed: 0.65,
  /** Sealed room with a purifier sized for it. */
  indoorsPurifier: 0.3,
  carWindowsOpen: 1.1,
  carRecirculation: 0.55,
} as const;

interface CommuteProfile {
  /** Average door-to-door speed in city traffic, km/h. */
  speedKmh: number;
  activity: ActivityLevel;
  /** PM2.5 inside the vehicle (or around you) relative to the outdoor reading. */
  factor: number;
}

export const COMMUTE_PROFILES: Readonly<Record<Exclude<CommuteMode, 'work_from_home'>, CommuteProfile>> = {
  car: { speedKmh: 22, activity: 'rest', factor: MICROENVIRONMENT_FACTOR.carRecirculation },
  two_wheeler: { speedKmh: 25, activity: 'light', factor: 1.3 },
  auto_rickshaw: { speedKmh: 20, activity: 'rest', factor: 1.4 },
  bus: { speedKmh: 15, activity: 'rest', factor: 1.1 },
  metro: { speedKmh: 30, activity: 'rest', factor: 0.7 },
  cycle: { speedKmh: 12, activity: 'moderate', factor: 1.2 },
  walk: { speedKmh: 5, activity: 'light', factor: 1.2 },
};

/**
 * Berkeley Earth's rule of thumb: breathing 22 µg/m³ of PM2.5 for a day causes roughly
 * the same harm as smoking one cigarette (Muller & Muller, 2015).
 */
export const PM25_PER_CIGARETTE_DAY = 22;

/** Air moved in one relaxed breath, in litres. */
export const TIDAL_VOLUME_L = 0.5;

/** A well-fitted N95 filters ≥95%; real-world fit leaks, so we assume about 60% less inhaled. */
export const N95_REAL_WORLD_REDUCTION = 0.6;

/** Micrograms of a pollutant inhaled. */
export function inhaledDose(
  concentrationUgm3: number,
  activity: ActivityLevel,
  hours: number,
  factor = 1,
): number {
  if (concentrationUgm3 <= 0 || hours <= 0) return 0;
  return concentrationUgm3 * BREATHING_RATE_M3_PER_HOUR[activity] * hours * factor;
}

export function cigarettesPerDay(pm25DailyMean: number): number {
  return Math.max(0, pm25DailyMean) / PM25_PER_CIGARETTE_DAY;
}

/** Micrograms of PM2.5 carried by a single relaxed breath. */
export function pm25PerBreath(pm25: number): number {
  return Math.max(0, pm25) * (TIDAL_VOLUME_L / 1000);
}

/** Percentage reduction going from `before` to `after` (0–100, never negative). */
export function percentReduction(before: number, after: number): number {
  if (before <= 0) return 0;
  return Math.max(0, Math.min(100, ((before - after) / before) * 100));
}

/** Round-trip commute duration in hours. */
export function commuteHours(mode: CommuteMode, oneWayKm: number): number {
  if (mode === 'work_from_home' || oneWayKm <= 0) return 0;
  return (2 * oneWayKm) / COMMUTE_PROFILES[mode].speedKmh;
}

/** PM2.5 inhaled on a round-trip commute, in µg. */
export function commuteDose(mode: CommuteMode, oneWayKm: number, pm25: number): number {
  if (mode === 'work_from_home') return 0;
  const profile = COMMUTE_PROFILES[mode];
  return inhaledDose(pm25, profile.activity, commuteHours(mode, oneWayKm), profile.factor);
}

/** PM2.5 the whole household inhales in a day spent mostly indoors, in µg. */
export function householdDailyDose(household: Household, pm25: number, indoorFactor: number): number {
  const airPerDay =
    household.adults * DAILY_AIR_M3.adult +
    household.children * DAILY_AIR_M3.child +
    household.elderly * DAILY_AIR_M3.elderly;
  return Math.max(0, pm25) * airPerDay * indoorFactor;
}
