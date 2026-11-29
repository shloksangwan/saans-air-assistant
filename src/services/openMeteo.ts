import type { PollutantSeries } from '../domain/aqi/compute.js';
import { POLLUTANT_IDS, type PollutantId } from '../domain/pollutants.js';
import type { AirData, Coordinates, WeatherSeries } from '../domain/types.js';
import { AsyncTtlCache } from './cache.js';
import { fetchJson } from './http.js';

/**
 * Open-Meteo: free, key-less, global. Air quality comes from the Copernicus
 * Atmosphere Monitoring Service (CAMS) models; weather from national weather models.
 */
export const AIR_QUALITY_ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';
export const WEATHER_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

const PAST_DAYS = 2;
const FORECAST_DAYS = 4;

/** Open-Meteo's variable name for each pollutant. */
const OPEN_METEO_VARIABLE: Readonly<Record<PollutantId, string>> = {
  pm2_5: 'pm2_5',
  pm10: 'pm10',
  no2: 'nitrogen_dioxide',
  so2: 'sulphur_dioxide',
  co: 'carbon_monoxide',
  o3: 'ozone',
};

export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataError';
  }
}

export function isValidCoordinates({ latitude, longitude }: Coordinates): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

function coordinateParams({ latitude, longitude }: Coordinates): Record<string, string> {
  return { latitude: latitude.toFixed(4), longitude: longitude.toFixed(4) };
}

export function buildAirQualityUrl(coordinates: Coordinates): string {
  const variables = POLLUTANT_IDS.map((id) => OPEN_METEO_VARIABLE[id]).join(',');
  const params = new URLSearchParams({
    ...coordinateParams(coordinates),
    hourly: variables,
    current: variables,
    past_days: String(PAST_DAYS),
    forecast_days: String(FORECAST_DAYS),
    timezone: 'auto',
    timeformat: 'unixtime',
  });
  return `${AIR_QUALITY_ENDPOINT}?${params}`;
}

export function buildWeatherUrl(coordinates: Coordinates): string {
  const params = new URLSearchParams({
    ...coordinateParams(coordinates),
    hourly: 'temperature_2m,wind_speed_10m,boundary_layer_height',
    past_days: String(PAST_DAYS),
    forecast_days: String(FORECAST_DAYS),
    timezone: 'auto',
    timeformat: 'unixtime',
  });
  return `${WEATHER_ENDPOINT}?${params}`;
}

type Json = Record<string, unknown>;

function asObject(value: unknown, what: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DataError(`Missing ${what} in the air-quality response.`);
  }
  return value as Json;
}

function numberArray(value: unknown, length: number): (number | null)[] {
  if (!Array.isArray(value)) return Array.from({ length }, () => null);
  return Array.from({ length }, (_, i) => {
    const item: unknown = value[i];
    return typeof item === 'number' && Number.isFinite(item) && item >= 0 ? item : null;
  });
}

function timeArray(value: unknown, what: string): number[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every((t) => Number.isInteger(t))) {
    throw new DataError(`Missing ${what} timestamps.`);
  }
  return value as number[];
}

/** Validates and normalises an Open-Meteo air-quality response. */
export function parseAirQuality(json: unknown, fetchedAt: number): Omit<AirData, 'weather'> {
  const root = asObject(json, 'body');
  const hourly = asObject(root.hourly, 'hourly data');
  const current = asObject(root.current, 'current data');
  const time = timeArray(hourly.time, 'hourly');

  const values = Object.fromEntries(
    POLLUTANT_IDS.map((id) => [id, numberArray(hourly[OPEN_METEO_VARIABLE[id]], time.length)]),
  ) as Record<PollutantId, (number | null)[]>;
  const series: PollutantSeries = { time, values };

  const hasAnyParticulate =
    values.pm2_5.some((v) => v !== null) || values.pm10.some((v) => v !== null);
  if (!hasAnyParticulate) throw new DataError('No particulate data is available for this spot.');

  const currentTime =
    typeof current.time === 'number' ? current.time : Math.floor(fetchedAt / 1000);
  // The current hour sits inside the hourly series; pick the last hour that has started.
  const firstLater = time.findIndex((t) => t > currentTime);
  const currentIndex = firstLater === -1 ? time.length - 1 : Math.max(0, firstLater - 1);

  const timeZone = typeof root.timezone === 'string' && root.timezone ? root.timezone : 'UTC';
  const utcOffsetSeconds =
    typeof root.utc_offset_seconds === 'number' ? root.utc_offset_seconds : 0;

  return {
    timeZone,
    utcOffsetSeconds,
    currentTime: time[currentIndex] ?? currentTime,
    currentIndex,
    series,
    fetchedAt,
  };
}

/** Weather is supporting context: a malformed response yields null rather than an error. */
export function parseWeather(json: unknown): WeatherSeries | null {
  try {
    const hourly = asObject(asObject(json, 'body').hourly, 'hourly weather');
    const time = timeArray(hourly.time, 'weather');
    return {
      time,
      temperatureC: numberArrayAllowingNegative(hourly.temperature_2m, time.length),
      windKmh: numberArray(hourly.wind_speed_10m, time.length),
      boundaryLayerM: numberArray(hourly.boundary_layer_height, time.length),
    };
  } catch {
    return null;
  }
}

function numberArrayAllowingNegative(value: unknown, length: number): (number | null)[] {
  if (!Array.isArray(value)) return Array.from({ length }, () => null);
  return Array.from({ length }, (_, i) => {
    const item: unknown = value[i];
    return typeof item === 'number' && Number.isFinite(item) ? item : null;
  });
}

const TEN_MINUTES = 10 * 60 * 1000;
const airCache = new AsyncTtlCache<AirData>(TEN_MINUTES, 20);

/** Rounds to ~1 km so nearby lookups share a cache entry (the model grid is coarser). */
function cacheKey({ latitude, longitude }: Coordinates): string {
  return `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
}

async function loadAirData(coordinates: Coordinates): Promise<AirData> {
  const [air, weather] = await Promise.allSettled([
    fetchJson(buildAirQualityUrl(coordinates)),
    fetchJson(buildWeatherUrl(coordinates)),
  ]);
  if (air.status === 'rejected') throw air.reason;
  const parsed = parseAirQuality(air.value, Date.now());
  return {
    ...parsed,
    weather: weather.status === 'fulfilled' ? parseWeather(weather.value) : null,
  };
}

/** Air quality plus weather for a place, cached for ten minutes. */
export function getAirData(
  coordinates: Coordinates,
  options: { refresh?: boolean } = {},
): Promise<AirData> {
  if (!isValidCoordinates(coordinates)) {
    return Promise.reject(new DataError('Those coordinates are not on Earth.'));
  }
  if (options.refresh) airCache.clear();
  return airCache.get(cacheKey(coordinates), () => loadAirData(coordinates));
}
