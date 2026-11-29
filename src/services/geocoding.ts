import type { Place } from '../domain/types.js';
import { AsyncTtlCache } from './cache.js';
import { fetchJson } from './http.js';

export const GEOCODING_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
export const QUERY_LIMITS = { min: 2, max: 80 } as const;
const MAX_RESULTS = 6;

/**
 * Normalises a search query: trims, collapses whitespace and strips characters
 * that never appear in place names. Returns null if nothing searchable is left.
 */
export function normalizeQuery(raw: string): string | null {
  const cleaned = raw
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}\s,.'’()-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, QUERY_LIMITS.max);
  return cleaned.length >= QUERY_LIMITS.min ? cleaned : null;
}

export function buildSearchUrl(query: string): string {
  const params = new URLSearchParams({
    name: query,
    count: String(MAX_RESULTS),
    language: 'en',
    format: 'json',
  });
  return `${GEOCODING_ENDPOINT}?${params}`;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : undefined;
}

export function parseSearchResults(json: unknown): Place[] {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((item: unknown): Place[] => {
    if (typeof item !== 'object' || item === null) return [];
    const record = item as Record<string, unknown>;
    const name = text(record.name);
    const { latitude, longitude } = record;
    if (!name || typeof latitude !== 'number' || typeof longitude !== 'number') return [];
    const countryCode = text(record.country_code)?.toUpperCase();
    return [
      {
        name,
        latitude,
        longitude,
        source: 'search',
        ...(text(record.admin1) ? { region: text(record.admin1) } : {}),
        ...(text(record.country) ? { country: text(record.country) } : {}),
        ...(countryCode && /^[A-Z]{2}$/.test(countryCode) ? { countryCode } : {}),
      },
    ];
  });
}

const searchCache = new AsyncTtlCache<Place[]>(60 * 60 * 1000, 100);

export function searchPlaces(rawQuery: string): Promise<Place[]> {
  const query = normalizeQuery(rawQuery);
  if (!query) return Promise.resolve([]);
  return searchCache.get(query.toLowerCase(), async () =>
    parseSearchResults(await fetchJson(buildSearchUrl(query), { timeoutMs: 8_000 })),
  );
}

/** "Pune, Maharashtra, India" */
export function describePlace(place: Place): string {
  return [place.name, place.region !== place.name ? place.region : undefined, place.country]
    .filter(Boolean)
    .join(', ');
}

/** "Pune, India": short enough for headings. */
export function shortPlaceName(place: Place): string {
  return place.country ? `${place.name}, ${place.country}` : place.name;
}
