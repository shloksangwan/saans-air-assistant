import { describe, expect, it } from 'vitest';
import { HOUR, type TimedValue } from '../../src/domain/forecast.js';
import { deriveInsights } from '../../src/domain/insights.js';
import {
  CHART,
  buildScales,
  describeForecast,
  describeHour,
  linePath,
} from '../../src/ui/components/forecastModel.js';
import { SERIES_START, syntheticAirData, winterCycle } from '../helpers.js';

const series = (values: (number | null)[]): TimedValue[] =>
  values.map((value, i) => ({ time: SERIES_START + i * HOUR, value }));

describe('buildScales', () => {
  it('maps the first and last hours to the edges of the plot', () => {
    const s = buildScales(series([10, 20, 30]));
    expect(s.x(SERIES_START)).toBe(CHART.pad.left);
    expect(s.x(SERIES_START + 2 * HOUR)).toBe(CHART.width - CHART.pad.right);
  });

  it('keeps the y-axis between 150 and 500 in steps of 50', () => {
    expect(buildScales(series([12])).yMax).toBe(150);
    expect(buildScales(series([212])).yMax).toBe(250);
    expect(buildScales(series([900])).yMax).toBe(500);
    expect(buildScales(series([])).yMax).toBe(150);
  });

  it('puts zero on the baseline and the maximum at the top', () => {
    const s = buildScales(series([0, 140]));
    expect(s.y(0)).toBe(CHART.height - CHART.pad.bottom);
    expect(s.y(s.yMax)).toBe(CHART.pad.top);
  });

  it('turns a pointer position into the nearest hour, clamped to the data', () => {
    const s = buildScales(series([1, 2, 3, 4, 5]));
    expect(s.indexAt(0)).toBe(0);
    expect(s.indexAt(0.5)).toBe(2);
    expect(s.indexAt(1.4)).toBe(4);
    expect(s.indexAt(-1)).toBe(0);
  });
});

describe('linePath', () => {
  it('lifts the pen over gaps instead of drawing through them', () => {
    const points = series([10, null, 30, 40]);
    const d = linePath(points, buildScales(points));
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/L/g)).toHaveLength(1);
  });
});

describe('chart wording', () => {
  const insights = deriveInsights(syntheticAirData({ pm25: winterCycle(260, 120) }), 'in')!;

  it('summarises the range, windows and trend', () => {
    const text = describeForecast(insights);
    expect(text).toMatch(/Today ranges from \d+ to \d+\./);
    expect(text).toMatch(/Cleanest in the next 24 hours:/);
    expect(text).toMatch(/The trend is (steady|improving|worsening)\./);
  });

  it('describes an hour with its value, band and tense', () => {
    const now = insights.aqiPoints.find((p) => p.time === insights.now)!;
    expect(describeHour(now, insights)).toMatch(/: \d+, [a-z ]+ \(now\)$/);
    expect(describeHour({ time: insights.now + HOUR, value: null }, insights)).toMatch(/no data$/);
  });
});
