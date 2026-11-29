import { describe, expect, it } from 'vitest';
import {
  HOUR,
  dailyRanges,
  findWindow,
  isWakingHour,
  localHour,
  stagnantHours,
  trendOf,
  valueAt,
  type TimedValue,
} from '../../src/domain/forecast.js';
import { IST_OFFSET, SERIES_START } from '../helpers.js';

function points(values: (number | null)[], start = SERIES_START): TimedValue[] {
  return values.map((value, i) => ({ time: start + i * HOUR, value }));
}

describe('local time', () => {
  it('applies the UTC offset', () => {
    expect(localHour(SERIES_START, IST_OFFSET)).toBe(0);
    expect(localHour(SERIES_START + 7 * HOUR, IST_OFFSET)).toBe(7);
  });

  it('treats 6 am to 10 pm as waking hours', () => {
    expect(isWakingHour(SERIES_START + 5 * HOUR, IST_OFFSET)).toBe(false);
    expect(isWakingHour(SERIES_START + 6 * HOUR, IST_OFFSET)).toBe(true);
    expect(isWakingHour(SERIES_START + 22 * HOUR, IST_OFFSET)).toBe(false);
  });
});

describe('findWindow', () => {
  const data = points([50, 40, 10, 12, 30, 90, 95, 20]);
  const range = { from: SERIES_START, to: SERIES_START + 8 * HOUR, hours: 2 };

  it('finds the cleanest block', () => {
    const window = findWindow(data, { ...range, pick: 'cleanest' });
    expect(window).toEqual({
      start: SERIES_START + 2 * HOUR,
      end: SERIES_START + 4 * HOUR,
      mean: 11,
    });
  });

  it('finds the worst block', () => {
    expect(findWindow(data, { ...range, pick: 'worst' })?.mean).toBe(92.5);
  });

  it('never spans a missing hour', () => {
    const gappy = points([10, null, 11, 50, 60]);
    const window = findWindow(gappy, { ...range, to: SERIES_START + 5 * HOUR, pick: 'cleanest' });
    expect(window?.start).toBe(SERIES_START + 2 * HOUR);
  });

  it('respects eligibility', () => {
    const window = findWindow(data, {
      ...range,
      pick: 'cleanest',
      isEligible: (time) => time >= SERIES_START + 5 * HOUR,
    });
    expect(window?.start).toBe(SERIES_START + 6 * HOUR);
  });

  it('returns null when no block is long enough', () => {
    expect(findWindow(points([1]), { ...range, pick: 'cleanest' })).toBeNull();
  });
});

describe('trendOf', () => {
  const now = SERIES_START + 24 * HOUR;
  const build = (past: number, next: number) =>
    points([...Array.from({ length: 24 }, () => past), ...Array.from({ length: 24 }, () => next)]);

  it('detects improvement, worsening and steadiness', () => {
    expect(trendOf(build(200, 100), now)).toBe('improving');
    expect(trendOf(build(100, 200), now)).toBe('worsening');
    expect(trendOf(build(100, 105), now)).toBe('steady');
  });
});

describe('dailyRanges', () => {
  it('groups hours by local calendar day', () => {
    const days = dailyRanges(
      points(Array.from({ length: 48 }, (_, i) => (i < 24 ? 10 : 20))),
      IST_OFFSET,
    );
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ dayStart: SERIES_START, min: 10, max: 10 });
    expect(days[1]?.mean).toBe(20);
  });
});

describe('stagnantHours', () => {
  it('flags hours with a shallow boundary layer and little wind', () => {
    const time = [SERIES_START, SERIES_START + HOUR, SERIES_START + 2 * HOUR];
    const weather = {
      time,
      temperatureC: [10, 10, 10],
      windKmh: [2, 2, 15],
      boundaryLayerM: [80, 900, 80],
    };
    expect(stagnantHours(weather, SERIES_START, SERIES_START + 3 * HOUR)).toEqual([SERIES_START]);
  });
});

describe('valueAt', () => {
  it('returns the latest known value at or before the time', () => {
    const data = points([5, null, 7]);
    expect(valueAt(data, SERIES_START + HOUR)).toBe(5);
    expect(valueAt(data, SERIES_START + 2 * HOUR)).toBe(7);
  });
});
