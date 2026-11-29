/**
 * The household profile is shared by the browser (which collects it) and the server
 * (which validates it before it reaches the language model). Keeping the allowed values
 * in one place means the two sides cannot drift apart.
 */

export const COMMUTE_MODES = [
  'car',
  'two_wheeler',
  'auto_rickshaw',
  'bus',
  'metro',
  'cycle',
  'walk',
  'work_from_home',
] as const;
export type CommuteMode = (typeof COMMUTE_MODES)[number];

export const HOME_TYPES = ['apartment', 'independent_house'] as const;
export type HomeType = (typeof HOME_TYPES)[number];

export const COOKING_FUELS = ['lpg_or_png', 'induction', 'biomass_or_kerosene'] as const;
export type CookingFuel = (typeof COOKING_FUELS)[number];

export const HEATING_TYPES = ['none', 'electric', 'gas', 'wood_or_coal'] as const;
export type HeatingType = (typeof HEATING_TYPES)[number];

export const HEALTH_CONDITIONS = [
  'asthma',
  'copd',
  'heart_disease',
  'pregnancy',
  'allergies',
] as const;
export type HealthCondition = (typeof HEALTH_CONDITIONS)[number];

export interface Household {
  adults: number;
  children: number;
  elderly: number;
  conditions: HealthCondition[];
  commute: CommuteMode;
  /** One-way commute distance in kilometres. */
  commuteKm: number;
  home: HomeType;
  nearBusyRoad: boolean;
  cooking: CookingFuel;
  heating: HeatingType;
  hasPurifier: boolean;
  outdoorExercise: boolean;
}

export const HOUSEHOLD_LIMITS = {
  maxMembersPerGroup: 12,
  maxCommuteKm: 100,
} as const;

export const DEFAULT_HOUSEHOLD: Readonly<Household> = Object.freeze({
  adults: 2,
  children: 1,
  elderly: 1,
  conditions: [],
  commute: 'two_wheeler',
  commuteKm: 8,
  home: 'apartment',
  nearBusyRoad: true,
  cooking: 'lpg_or_png',
  heating: 'none',
  hasPurifier: false,
  outdoorExercise: true,
});

export function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value);
}

function toCount(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(HOUSEHOLD_LIMITS.maxMembersPerGroup, Math.max(0, Math.round(value)));
}

/**
 * Turns untrusted input (localStorage, a request body) into a valid Household.
 * Unknown keys are dropped and every field falls back to a safe default.
 */
export function sanitizeHousehold(input: unknown): Household {
  const raw = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const base = DEFAULT_HOUSEHOLD;

  const conditions = Array.isArray(raw.conditions)
    ? [...new Set(raw.conditions.filter((c) => isOneOf(HEALTH_CONDITIONS, c)))]
    : [...base.conditions];

  const commuteKm =
    typeof raw.commuteKm === 'number' && Number.isFinite(raw.commuteKm)
      ? Math.min(HOUSEHOLD_LIMITS.maxCommuteKm, Math.max(0, Math.round(raw.commuteKm * 10) / 10))
      : base.commuteKm;

  const household: Household = {
    adults: toCount(raw.adults, base.adults),
    children: toCount(raw.children, base.children),
    elderly: toCount(raw.elderly, base.elderly),
    conditions,
    commute: isOneOf(COMMUTE_MODES, raw.commute) ? raw.commute : base.commute,
    commuteKm,
    home: isOneOf(HOME_TYPES, raw.home) ? raw.home : base.home,
    nearBusyRoad: typeof raw.nearBusyRoad === 'boolean' ? raw.nearBusyRoad : base.nearBusyRoad,
    cooking: isOneOf(COOKING_FUELS, raw.cooking) ? raw.cooking : base.cooking,
    heating: isOneOf(HEATING_TYPES, raw.heating) ? raw.heating : base.heating,
    hasPurifier: typeof raw.hasPurifier === 'boolean' ? raw.hasPurifier : base.hasPurifier,
    outdoorExercise:
      typeof raw.outdoorExercise === 'boolean' ? raw.outdoorExercise : base.outdoorExercise,
  };

  // A household always has at least one person in it.
  if (household.adults + household.children + household.elderly === 0) household.adults = 1;
  return household;
}
