import { categoryFor } from '../../domain/aqi/scales.js';
import { HOUR, type TimedValue } from '../../domain/forecast.js';
import { formatHour, formatWeekday, formatWindow } from '../../domain/format.js';
import type { Insights } from '../../domain/insights.js';

/**
 * Pure geometry and wording for the forecast chart: no DOM here, so it is unit-tested
 * directly. Coordinates are in the SVG's own viewBox units.
 */

export const CHART = {
  width: 960,
  height: 300,
  pad: { top: 26, right: 92, bottom: 34, left: 8 },
} as const;

/** Smallest and largest top of the y-axis (AQI). */
const Y_AXIS = { min: 150, max: 500, step: 50, headroom: 20 } as const;

export interface ChartScales {
  start: number;
  end: number;
  yMax: number;
  /** Unix seconds → x. */
  x: (time: number) => number;
  /** AQI → y. */
  y: (value: number) => number;
  /** Fraction of the plot width (0–1) → index of the nearest hour. */
  indexAt: (fraction: number) => number;
}

export const plotWidth = CHART.width - CHART.pad.left - CHART.pad.right;
export const plotHeight = CHART.height - CHART.pad.top - CHART.pad.bottom;

export function buildScales(points: readonly TimedValue[]): ChartScales {
  const start = points.at(0)?.time ?? 0;
  const end = points.at(-1)?.time ?? start + HOUR;
  const span = Math.max(HOUR, end - start);
  const highest = Math.max(0, ...points.map((point) => point.value ?? 0));
  const yMax = Math.min(
    Y_AXIS.max,
    Math.max(Y_AXIS.min, Math.ceil((highest + Y_AXIS.headroom) / Y_AXIS.step) * Y_AXIS.step),
  );
  const lastIndex = Math.max(0, points.length - 1);
  return {
    start,
    end,
    yMax,
    x: (time) => CHART.pad.left + ((time - start) / span) * plotWidth,
    y: (value) => CHART.pad.top + (1 - value / yMax) * plotHeight,
    indexAt: (fraction) => Math.min(lastIndex, Math.max(0, Math.round((fraction * span) / HOUR))),
  };
}

/** An SVG path through the points, lifting the pen over gaps in the data. */
export function linePath(points: readonly TimedValue[], scales: ChartScales): string {
  let d = '';
  let penDown = false;
  for (const point of points) {
    if (point.value === null) {
      penDown = false;
      continue;
    }
    d += `${penDown ? 'L' : 'M'}${scales.x(point.time).toFixed(1)} ${scales.y(point.value).toFixed(1)}`;
    penDown = true;
  }
  return d;
}

/** One-paragraph summary of the chart for screen readers. */
export function describeForecast(insights: Insights): string {
  const { days, timeZone, cleanest, worst, trend, now } = insights;
  const today = days.find((day) => now >= day.dayStart && now < day.dayStart + 24 * HOUR);
  return [
    'Hourly air-quality index for the past two days and the next four.',
    today ? `Today ranges from ${Math.round(today.min)} to ${Math.round(today.max)}.` : '',
    cleanest ? `Cleanest in the next 24 hours: ${formatWindow(cleanest, timeZone)}.` : '',
    worst ? `Worst: ${formatWindow(worst, timeZone)}.` : '',
    `The trend is ${trend}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** "Monday 3 pm: 212, poor (forecast)" */
export function describeHour(point: TimedValue, insights: Insights): string {
  const { timeZone, scale, now } = insights;
  const when = `${formatWeekday(point.time, timeZone)} ${formatHour(point.time, timeZone)}`;
  if (point.value === null) return `${when}: no data`;
  const band = categoryFor(scale, point.value).label.toLowerCase();
  const tense =
    point.time > now ? 'forecast' : point.time === now ? 'now' : 'estimated by the model';
  return `${when}: ${Math.round(point.value)}, ${band} (${tense})`;
}
