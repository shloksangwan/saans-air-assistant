import { describe, expect, it } from 'vitest';
import { readingAt, trailingMean } from '../../src/domain/aqi/compute.js';
import {
  INDIA_NAQI_SCALE,
  US_EPA_SCALE,
  categoryFor,
  severityOf,
  subIndex,
} from '../../src/domain/aqi/scales.js';
import { syntheticAirData } from '../helpers.js';

describe('US EPA sub-index', () => {
  const pm25 = US_EPA_SCALE.rules.pm2_5;

  it.each([
    [0, 0],
    [9.0, 50],
    [9.1, 51],
    [35.4, 100],
    [35.5, 101],
    [55.4, 150],
    [125.4, 200],
    [165.3, 240],
    [225.5, 301],
  ])('PM2.5 %d µg/m³ → %d', (concentration, expected) => {
    expect(subIndex(pm25, concentration)).toBe(expected);
  });

  it('truncates before lookup, so values between published bands are not lost', () => {
    expect(subIndex(pm25, 9.05)).toBe(50);
  });

  it('converts CO from µg/m³ to ppm before applying the table', () => {
    // 3779 µg/m³ ≈ 3.30 ppm → truncated to 3.2 ppm → (50 / 4.4) × 3.2 ≈ 36
    expect(subIndex(US_EPA_SCALE.rules.co, 3779)).toBe(36);
  });

  it('converts NO₂ from µg/m³ to ppb', () => {
    // 100 µg/m³ ≈ 53 ppb → top of "Good"
    expect(subIndex(US_EPA_SCALE.rules.no2, 100)).toBe(50);
  });

  it('caps values above the table at the top of the scale', () => {
    expect(subIndex(pm25, 900)).toBe(500);
  });

  it.each([null, -1, Number.NaN])('returns null for %s', (value) => {
    expect(subIndex(pm25, value)).toBeNull();
  });
});

describe('India NAQI sub-index', () => {
  const pm25 = INDIA_NAQI_SCALE.rules.pm2_5;

  it.each([
    [30, 50],
    [60, 100],
    [90, 200],
    [120, 300],
    [165.3, 335],
    [250, 400],
    [380, 500],
    [600, 500],
  ])('PM2.5 %d µg/m³ → %d', (concentration, expected) => {
    expect(subIndex(pm25, concentration)).toBe(expected);
  });

  it('reads CO in mg/m³', () => {
    expect(subIndex(INDIA_NAQI_SCALE.rules.co, 2000)).toBe(100);
  });
});

describe('categories and severity', () => {
  it('maps AQI to the right band on each scale', () => {
    expect(categoryFor(US_EPA_SCALE, 240).label).toBe('Very unhealthy');
    expect(categoryFor(INDIA_NAQI_SCALE, 312).label).toBe('Very poor');
    expect(categoryFor(INDIA_NAQI_SCALE, 0).label).toBe('Good');
    expect(categoryFor(INDIA_NAQI_SCALE, 650).label).toBe('Severe');
  });

  it('bands cover 0–500 without gaps on both scales', () => {
    for (const scale of [US_EPA_SCALE, INDIA_NAQI_SCALE]) {
      scale.categories.forEach((category, i) => {
        const next = scale.categories[i + 1];
        if (next) expect(next.min).toBe(category.max + 1);
      });
      expect(scale.categories.at(-1)?.max).toBe(500);
    }
  });

  it('severity rises monotonically from 0 to 1', () => {
    let previous = -1;
    for (let aqi = 0; aqi <= 500; aqi += 5) {
      const severity = severityOf(INDIA_NAQI_SCALE, aqi);
      expect(severity).toBeGreaterThanOrEqual(previous);
      expect(severity).toBeLessThanOrEqual(1);
      previous = severity;
    }
  });
});

describe('trailingMean', () => {
  it('averages the window ending at the index', () => {
    expect(trailingMean([1, 2, 3, 4], 3, 2)).toBe(3.5);
  });

  it('needs 75% coverage of the window', () => {
    expect(trailingMean([null, null, 3, 4], 3, 4)).toBeNull();
    expect(trailingMean([null, 2, 3, 4], 3, 4)).toBe(3);
  });

  it('rejects out-of-range indices', () => {
    expect(trailingMean([1, 2], 5, 1)).toBeNull();
  });
});

describe('readingAt', () => {
  it('takes the highest sub-index and names the dominant pollutant', () => {
    const air = syntheticAirData({ pm25: 200, others: { pm10: 50 } });
    const reading = readingAt(INDIA_NAQI_SCALE, air.series, air.currentIndex);
    expect(reading?.dominant).toBe('pm2_5');
    expect(reading?.aqi).toBe(subIndex(INDIA_NAQI_SCALE.rules.pm2_5, 200));
    expect(reading?.category.label).toBe('Very poor');
  });

  it('returns null without particulate data', () => {
    const air = syntheticAirData();
    const values = {
      ...air.series.values,
      pm2_5: air.series.time.map(() => null),
      pm10: air.series.time.map(() => null),
    };
    expect(readingAt(US_EPA_SCALE, { ...air.series, values }, air.currentIndex)).toBeNull();
  });
});
