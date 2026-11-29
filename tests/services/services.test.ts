import { describe, expect, it, vi } from 'vitest';
import { deriveInsights } from '../../src/domain/insights.js';
import { AsyncTtlCache } from '../../src/services/cache.js';
import {
  buildSearchUrl,
  describePlace,
  normalizeQuery,
  parseSearchResults,
} from '../../src/services/geocoding.js';
import { HttpError, fetchJson } from '../../src/services/http.js';
import {
  DataError,
  buildAirQualityUrl,
  isValidCoordinates,
  parseAirQuality,
  parseWeather,
} from '../../src/services/openMeteo.js';
import { loadFixture } from '../helpers.js';

const delhi = { latitude: 28.6139, longitude: 77.209 };

describe('Open-Meteo air quality', () => {
  const raw = loadFixture('delhi-air-quality.json') as { current: { time: number } };
  const parsed = parseAirQuality(raw, 0);

  it('parses a real response into aligned series', () => {
    expect(parsed.timeZone).toBe('Asia/Kolkata');
    expect(parsed.utcOffsetSeconds).toBe(19_800);
    expect(parsed.series.values.pm2_5).toHaveLength(parsed.series.time.length);
    // "current" is on the UTC hour; IST hours start at :30, so it falls between two samples.
    const started = parsed.series.time[parsed.currentIndex]!;
    expect(started).toBeLessThanOrEqual(raw.current.time);
    expect(parsed.series.time[parsed.currentIndex + 1]!).toBeGreaterThan(raw.current.time);
  });

  it('produces insights from real data', () => {
    const insights = deriveInsights(
      { ...parsed, weather: parseWeather(loadFixture('delhi-weather.json')) },
      'in',
    );
    expect(insights).not.toBeNull();
    expect(insights!.reading.aqi).toBeGreaterThan(0);
    expect(insights!.aqiPoints.some((p) => p.value !== null)).toBe(true);
  });

  it('turns invalid numbers into gaps instead of failing', () => {
    const result = parseAirQuality(
      { current: { time: 7200 }, hourly: { time: [0, 3600, 7200], pm2_5: [10, -4, 'x'] } },
      0,
    );
    expect(result.series.values.pm2_5).toEqual([10, null, null]);
    expect(result.series.values.o3).toEqual([null, null, null]);
    expect(result.currentIndex).toBe(2);
  });

  it.each([
    [null, 'body'],
    [{ hourly: { time: [] }, current: {} }, 'timestamps'],
    [{ hourly: { time: [0] }, current: { time: 0 } }, 'particulate'],
  ])('rejects malformed responses (%#)', (body, message) => {
    expect(() => parseAirQuality(body, 0)).toThrow(DataError);
    expect(() => parseAirQuality(body, 0)).toThrow(message);
  });

  it('builds a request for every pollutant with unix timestamps', () => {
    const url = new URL(buildAirQualityUrl(delhi));
    expect(url.searchParams.get('hourly')).toContain('pm2_5');
    expect(url.searchParams.get('hourly')).toContain('sulphur_dioxide');
    expect(url.searchParams.get('timeformat')).toBe('unixtime');
    expect(url.searchParams.get('latitude')).toBe('28.6139');
  });

  it('validates coordinates', () => {
    expect(isValidCoordinates(delhi)).toBe(true);
    expect(isValidCoordinates({ latitude: 91, longitude: 0 })).toBe(false);
    expect(isValidCoordinates({ latitude: Number.NaN, longitude: 0 })).toBe(false);
  });

  it('returns null for an unusable weather response', () => {
    expect(parseWeather({ nope: true })).toBeNull();
  });
});

describe('geocoding', () => {
  it('normalises queries and rejects ones that are too short', () => {
    expect(normalizeQuery('  New   Delhi  ')).toBe('New Delhi');
    expect(normalizeQuery('<script>alert(1)</script>')).toBe('scriptalert(1)script');
    expect(normalizeQuery('a')).toBeNull();
    expect(normalizeQuery('São Paulo')).toBe('São Paulo');
  });

  it('parses a real response', () => {
    const places = parseSearchResults(loadFixture('pune-geocoding.json'));
    expect(places[0]).toMatchObject({
      name: 'Pune',
      countryCode: 'IN',
      region: 'Maharashtra',
      source: 'search',
    });
    expect(describePlace(places[0]!)).toBe('Pune, Maharashtra, India');
  });

  it('skips malformed results', () => {
    expect(parseSearchResults({ results: [{ name: 'X' }, null, 'y'] })).toEqual([]);
    expect(parseSearchResults({})).toEqual([]);
  });

  it('encodes the query safely', () => {
    expect(new URL(buildSearchUrl('a&b=c')).searchParams.get('name')).toBe('a&b=c');
  });
});

describe('AsyncTtlCache', () => {
  it('shares one in-flight request between callers', async () => {
    const cache = new AsyncTtlCache<number>(1000);
    const load = vi.fn(async () => 42);
    const [a, b] = await Promise.all([cache.get('k', load), cache.get('k', load)]);
    expect([a, b]).toEqual([42, 42]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('expires entries', async () => {
    let now = 0;
    const cache = new AsyncTtlCache<number>(1000, 10, () => now);
    const load = vi.fn(async () => now);
    await cache.get('k', load);
    now = 2000;
    await cache.get('k', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    const cache = new AsyncTtlCache<number>(1000);
    await expect(cache.get('k', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    await Promise.resolve();
    await expect(cache.get('k', async () => 1)).resolves.toBe(1);
  });

  it('evicts the oldest entry beyond its size', async () => {
    const cache = new AsyncTtlCache<number>(1000, 2);
    await cache.get('a', async () => 1);
    await cache.get('b', async () => 2);
    await cache.get('c', async () => 3);
    expect(cache.size).toBe(2);
  });
});

describe('fetchJson', () => {
  it('wraps HTTP errors', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 503 }));
    await expect(fetchJson('https://example.test', { fetchImpl })).rejects.toBeInstanceOf(
      HttpError,
    );
  });

  it('wraps invalid JSON', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(fetchJson('https://example.test', { fetchImpl })).rejects.toThrow(
      'not valid JSON',
    );
  });

  it('returns parsed JSON', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ ok: true }));
    await expect(fetchJson('https://example.test', { fetchImpl })).resolves.toEqual({ ok: true });
  });
});
