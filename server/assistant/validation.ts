import {
  ACTION_ID_PATTERN,
  ASSISTANT_LIMITS,
  POLLUTANT_IDS,
  SCALE_IDS,
  TRENDS,
  type AssistantAction,
  type AssistantContext,
  type AssistantRequest,
} from '../../shared/assistant.js';
import {
  COMMUTE_MODES,
  COOKING_FUELS,
  HEALTH_CONDITIONS,
  HEATING_TYPES,
  HOME_TYPES,
  HOUSEHOLD_LIMITS,
  isOneOf,
  type Household,
} from '../../shared/household.js';

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

class InvalidField extends Error {}

type Json = Record<string, unknown>;

function object(value: unknown, field: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidField(`${field} must be an object`);
  }
  return value as Json;
}

/** Strips control characters (which could smuggle formatting into the prompt) and limits length. */
function text(value: unknown, field: string, max: number, { optional = false } = {}): string {
  if (typeof value !== 'string') throw new InvalidField(`${field} must be text`);
  const cleaned = value
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!optional && cleaned.length === 0) throw new InvalidField(`${field} must not be empty`);
  if (cleaned.length > max) throw new InvalidField(`${field} must be at most ${max} characters`);
  return cleaned;
}

function nullableText(value: unknown, field: string, max: number): string | null {
  return value === null ? null : text(value, field, max);
}

function number(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new InvalidField(`${field} must be a number from ${min} to ${max}`);
  }
  return value;
}

function nullableNumber(value: unknown, field: string, min: number, max: number): number | null {
  return value === null ? null : number(value, field, min, max);
}

function integer(value: unknown, field: string, min: number, max: number): number {
  const n = number(value, field, min, max);
  if (!Number.isInteger(n)) throw new InvalidField(`${field} must be a whole number`);
  return n;
}

function boolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new InvalidField(`${field} must be true or false`);
  return value;
}

function oneOf<T extends string>(options: readonly T[], value: unknown, field: string): T {
  if (!isOneOf(options, value)) throw new InvalidField(`${field} is not an allowed value`);
  return value;
}

function household(value: unknown): Household {
  const raw = object(value, 'household');
  const max = HOUSEHOLD_LIMITS.maxMembersPerGroup;
  if (!Array.isArray(raw.conditions) || raw.conditions.length > HEALTH_CONDITIONS.length) {
    throw new InvalidField('household.conditions must be a short list');
  }
  return {
    adults: integer(raw.adults, 'household.adults', 0, max),
    children: integer(raw.children, 'household.children', 0, max),
    elderly: integer(raw.elderly, 'household.elderly', 0, max),
    conditions: [
      ...new Set(raw.conditions.map((c) => oneOf(HEALTH_CONDITIONS, c, 'household.conditions'))),
    ],
    commute: oneOf(COMMUTE_MODES, raw.commute, 'household.commute'),
    commuteKm: number(raw.commuteKm, 'household.commuteKm', 0, HOUSEHOLD_LIMITS.maxCommuteKm),
    home: oneOf(HOME_TYPES, raw.home, 'household.home'),
    nearBusyRoad: boolean(raw.nearBusyRoad, 'household.nearBusyRoad'),
    cooking: oneOf(COOKING_FUELS, raw.cooking, 'household.cooking'),
    heating: oneOf(HEATING_TYPES, raw.heating, 'household.heating'),
    hasPurifier: boolean(raw.hasPurifier, 'household.hasPurifier'),
    outdoorExercise: boolean(raw.outdoorExercise, 'household.outdoorExercise'),
  };
}

function actions(value: unknown): AssistantAction[] {
  if (!Array.isArray(value) || value.length > ASSISTANT_LIMITS.maxActions) {
    throw new InvalidField(`actions must be a list of at most ${ASSISTANT_LIMITS.maxActions}`);
  }
  return value.map((item, i) => {
    const raw = object(item, `actions[${i}]`);
    const id = text(raw.id, `actions[${i}].id`, 40);
    if (!ACTION_ID_PATTERN.test(id))
      throw new InvalidField(`actions[${i}].id has an invalid format`);
    return {
      id,
      title: text(raw.title, `actions[${i}].title`, ASSISTANT_LIMITS.maxActionTitleChars),
      impact: text(raw.impact, `actions[${i}].impact`, ASSISTANT_LIMITS.maxActionImpactChars),
    };
  });
}

function context(value: unknown): AssistantContext {
  const raw = object(value, 'context');
  const label = ASSISTANT_LIMITS.maxLabelChars;
  return {
    place: text(raw.place, 'context.place', ASSISTANT_LIMITS.maxPlaceChars),
    scale: oneOf(SCALE_IDS, raw.scale, 'context.scale'),
    aqi: integer(raw.aqi, 'context.aqi', 0, 1000),
    category: text(raw.category, 'context.category', label),
    dominantPollutant: oneOf(POLLUTANT_IDS, raw.dominantPollutant, 'context.dominantPollutant'),
    pm25: nullableNumber(raw.pm25, 'context.pm25', 0, 2000),
    cigarettesPerDay: nullableNumber(raw.cigarettesPerDay, 'context.cigarettesPerDay', 0, 200),
    localTime: text(raw.localTime, 'context.localTime', 20),
    cleanestWindow: nullableText(raw.cleanestWindow, 'context.cleanestWindow', label),
    worstWindow: nullableText(raw.worstWindow, 'context.worstWindow', label),
    trend: oneOf(TRENDS, raw.trend, 'context.trend'),
    stagnantAir: boolean(raw.stagnantAir, 'context.stagnantAir'),
    temperatureC: nullableNumber(raw.temperatureC, 'context.temperatureC', -90, 60),
    windKmh: nullableNumber(raw.windKmh, 'context.windKmh', 0, 400),
    household: household(raw.household),
    actions: actions(raw.actions),
  };
}

/**
 * Validates an untrusted request body against the shared contract. Unknown keys are
 * dropped; the first problem found is reported (without echoing the input back).
 */
export function validateAssistantRequest(body: unknown): Validation<AssistantRequest> {
  try {
    const raw = object(body, 'body');
    const mode = oneOf(['briefing', 'ask'] as const, raw.mode, 'mode');
    const ctx = context(raw.context);
    if (mode === 'briefing') return { ok: true, value: { mode, context: ctx } };
    const question = text(raw.question, 'question', ASSISTANT_LIMITS.maxQuestionChars);
    return { ok: true, value: { mode, context: ctx, question } };
  } catch (error) {
    if (error instanceof InvalidField) return { ok: false, error: error.message };
    throw error;
  }
}
