import type { CommuteMode } from '../../shared/household.js';

/**
 * Emission factors per passenger-kilometre for Indian city travel.
 * CO₂ follows the India GHG Program's road-transport factors and DMRC's reported
 * metro intensity; PM2.5 includes exhaust plus brake, tyre and road-dust emissions,
 * which dominate for modern vehicles. Values are deliberately round: they are for
 * comparing choices, not for an inventory.
 */
export interface EmissionFactor {
  co2Kg: number;
  pm25G: number;
}

export const COMMUTE_EMISSIONS: Readonly<Record<CommuteMode, EmissionFactor>> = {
  car: { co2Kg: 0.14, pm25G: 0.035 },
  two_wheeler: { co2Kg: 0.04, pm25G: 0.012 },
  auto_rickshaw: { co2Kg: 0.06, pm25G: 0.015 },
  bus: { co2Kg: 0.03, pm25G: 0.006 },
  metro: { co2Kg: 0.02, pm25G: 0.001 },
  cycle: { co2Kg: 0, pm25G: 0 },
  walk: { co2Kg: 0, pm25G: 0 },
  work_from_home: { co2Kg: 0, pm25G: 0 },
};

/** Grams of PM2.5 released per kilogram of leaves or rubbish burned in the open (Wiedinmyer et al., 2014). */
export const OPEN_BURNING_PM25_G_PER_KG = 10;

/** A burning mosquito coil releases as much PM2.5 as 75–137 cigarettes (Liu et al., 2003). */
export const MOSQUITO_COIL_CIGARETTES = 75;

/** Fuel an idling petrol car burns, litres per hour, and CO₂ per litre of petrol. */
export const IDLING_LITRES_PER_HOUR = 0.8;
export const PETROL_CO2_KG_PER_LITRE = 2.3;

export const WORKING_DAYS_PER_WEEK = 5;
export const WEEKS_PER_YEAR = 48;

export interface CommuteFootprint {
  co2KgPerWeek: number;
  pm25GPerWeek: number;
}

export function commuteFootprint(
  mode: CommuteMode,
  oneWayKm: number,
  daysPerWeek = WORKING_DAYS_PER_WEEK,
  sharedBy = 1,
): CommuteFootprint {
  const km = Math.max(0, oneWayKm) * 2 * daysPerWeek;
  const factor = COMMUTE_EMISSIONS[mode];
  const share = Math.max(1, sharedBy);
  return { co2KgPerWeek: (km * factor.co2Kg) / share, pm25GPerWeek: (km * factor.pm25G) / share };
}

export interface Savings {
  co2KgPerWeek: number;
  co2KgPerYear: number;
  pm25GPerYear: number;
}

/** What a household saves by commuting with `to` instead of `from` (can be zero, never negative). */
export function commuteSwapSavings(
  from: CommuteMode,
  to: CommuteMode,
  oneWayKm: number,
  options: { daysPerWeek?: number; sharedBy?: number } = {},
): Savings {
  const days = options.daysPerWeek ?? WORKING_DAYS_PER_WEEK;
  const before = commuteFootprint(from, oneWayKm, days);
  const after = commuteFootprint(to, oneWayKm, days, options.sharedBy ?? 1);
  const co2KgPerWeek = Math.max(0, before.co2KgPerWeek - after.co2KgPerWeek);
  const pm25GPerWeek = Math.max(0, before.pm25GPerWeek - after.pm25GPerWeek);
  return {
    co2KgPerWeek,
    co2KgPerYear: co2KgPerWeek * WEEKS_PER_YEAR,
    pm25GPerYear: pm25GPerWeek * WEEKS_PER_YEAR,
  };
}

/** PM2.5 (g) released by burning `kg` of leaves or rubbish in the open. */
export function openBurningPm25(kg: number): number {
  return Math.max(0, kg) * OPEN_BURNING_PM25_G_PER_KG;
}

/** Kilometres a car would have to drive to release `pm25G` grams of PM2.5. */
export function carKmEquivalent(pm25G: number): number {
  return pm25G / COMMUTE_EMISSIONS.car.pm25G;
}

/** CO₂ (kg) saved per week by switching the engine off instead of idling `minutesPerDay`. */
export function idlingCo2PerWeek(
  minutesPerDay: number,
  daysPerWeek = WORKING_DAYS_PER_WEEK,
): number {
  return (
    (Math.max(0, minutesPerDay) / 60) *
    IDLING_LITRES_PER_HOUR *
    PETROL_CO2_KG_PER_LITRE *
    daysPerWeek
  );
}
