import type { Place } from './types.js';

function preset(
  name: string,
  country: string,
  countryCode: string,
  latitude: number,
  longitude: number,
): Place {
  return { name, country, countryCode, latitude, longitude, source: 'preset' };
}

/** Where the page opens on a first visit: the city most associated with winter smog. */
export const DEFAULT_PLACE: Place = {
  ...preset('New Delhi', 'India', 'IN', 28.6139, 77.209),
  region: 'Delhi',
};

/** A hill town that usually breathes easier than the plains: the default comparison. */
export const DEFAULT_COMPARE_PLACE: Place = preset('Shimla', 'India', 'IN', 31.1048, 77.1734);

/** Cities people often compare against; picking one fetches its live data. */
export const COMPARE_PRESETS: readonly Place[] = [
  DEFAULT_COMPARE_PLACE,
  preset('Bengaluru', 'India', 'IN', 12.9716, 77.5946),
  preset('Mumbai', 'India', 'IN', 19.076, 72.8777),
  preset('Kolkata', 'India', 'IN', 22.5726, 88.3639),
  preset('London', 'United Kingdom', 'GB', 51.5072, -0.1276),
  preset('Zurich', 'Switzerland', 'CH', 47.3769, 8.5417),
];
