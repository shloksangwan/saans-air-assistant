import type { PollutantSeries } from './aqi/compute.js';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type PlaceSource = 'search' | 'geolocation' | 'map' | 'preset';

export interface Place extends Coordinates {
  name: string;
  region?: string;
  country?: string;
  /** ISO 3166-1 alpha-2, upper case. */
  countryCode?: string;
  source: PlaceSource;
}

/** Hourly weather that explains why smog builds up. */
export interface WeatherSeries {
  readonly time: readonly number[];
  readonly temperatureC: readonly (number | null)[];
  readonly windKmh: readonly (number | null)[];
  /** Height of the mixed layer of air near the ground, in metres. Low = trapped smog. */
  readonly boundaryLayerM: readonly (number | null)[];
}

/** Everything fetched for one place, normalised and validated. */
export interface AirData {
  /** IANA time zone of the place, e.g. "Asia/Kolkata". */
  timeZone: string;
  utcOffsetSeconds: number;
  /** Start of the model hour the "current" values describe (unix seconds). */
  currentTime: number;
  /** Index in `series.time` of the current hour. */
  currentIndex: number;
  series: PollutantSeries;
  weather: WeatherSeries | null;
  /** When the browser received the data (unix ms). */
  fetchedAt: number;
}
