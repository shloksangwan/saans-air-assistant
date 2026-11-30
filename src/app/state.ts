import { SCALE_IDS, type AssistantBriefing, type ScaleId } from '../../shared/assistant.js';
import { isOneOf, sanitizeHousehold, type Household } from '../../shared/household.js';
import type { Insights } from '../domain/insights.js';
import { DEFAULT_COMPARE_PLACE, DEFAULT_PLACE } from '../domain/places.js';
import type { Plan } from '../domain/recommendations/types.js';
import type { AirData, Place } from '../domain/types.js';
import { isValidCoordinates } from '../services/openMeteo.js';
import { loadStored } from '../services/storage.js';
import type { BriefingStatus } from '../ui/components/planView.js';
import type { LoadStatus } from '../ui/components/reading.js';

/** Keys under which the user's choices are kept in localStorage. */
export const STORAGE_KEYS = {
  place: 'place',
  compare: 'compare',
  household: 'household',
  scale: 'scale',
} as const;

/** One place's air data and how far loading it has got. */
export interface AirSlot {
  status: LoadStatus;
  place: Place | null;
  data: AirData | null;
  error: string | null;
}

/** The page shows `home`; `other` is the city in "Breathe the difference". */
export type SlotKey = 'home' | 'other';

export interface AppState {
  scale: ScaleId;
  household: Household;
  home: AirSlot;
  other: AirSlot;
  insights: Insights | null;
  otherInsights: Insights | null;
  plan: Plan | null;
  briefing: AssistantBriefing | null;
  briefingStatus: BriefingStatus;
  briefingModel: string | null;
}

const MAX_PLACE_TEXT = 80;

export function emptySlot(place: Place | null): AirSlot {
  return { status: 'idle', place, data: null, error: null };
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= MAX_PLACE_TEXT ? value : undefined;
}

/** Validates a place read back from storage, which the user (or a bug) may have edited. */
export function sanitizePlace(raw: unknown): Place | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const { name, latitude, longitude } = record;
  if (typeof name !== 'string' || typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null;
  }
  if (!isValidCoordinates({ latitude, longitude })) return null;

  const place: Place = {
    name: name.slice(0, MAX_PLACE_TEXT),
    latitude,
    longitude,
    source: 'preset',
  };
  const region = optionalText(record.region);
  const country = optionalText(record.country);
  const countryCode = optionalText(record.countryCode);
  if (region) place.region = region;
  if (country) place.country = country;
  if (countryCode) place.countryCode = countryCode;
  return place;
}

export function sanitizeScale(raw: unknown): ScaleId | null {
  return isOneOf(SCALE_IDS, raw) ? raw : null;
}

/** The user's saved choices where they are still valid, sensible defaults otherwise. */
export function createInitialState(): AppState {
  const home = loadStored(STORAGE_KEYS.place, sanitizePlace) ?? DEFAULT_PLACE;
  const other = loadStored(STORAGE_KEYS.compare, sanitizePlace) ?? DEFAULT_COMPARE_PLACE;
  const defaultScale: ScaleId = home.countryCode === 'IN' ? 'in' : 'us';
  return {
    scale: loadStored(STORAGE_KEYS.scale, sanitizeScale) ?? defaultScale,
    household: loadStored(STORAGE_KEYS.household, sanitizeHousehold) ?? sanitizeHousehold(null),
    home: emptySlot(home),
    other: emptySlot(other),
    insights: null,
    otherInsights: null,
    plan: null,
    briefing: null,
    briefingStatus: 'idle',
    briefingModel: null,
  };
}
