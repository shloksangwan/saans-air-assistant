import type { ScaleId, Trend } from '../../shared/assistant.js';
import { aqiSeries, readingAt, trailingMean, type AqiReading } from './aqi/compute.js';
import { SCALES, severityOf, type AqiScale } from './aqi/scales.js';
import { cigarettesPerDay } from './exposure.js';
import {
  HOUR,
  dailyRanges,
  findWindow,
  isWakingHour,
  stagnantHours,
  trendOf,
  type DayRange,
  type TimeWindow,
  type TimedValue,
} from './forecast.js';
import { POLLUTANT_IDS, type PollutantId } from './pollutants.js';
import type { AirData } from './types.js';

export interface WeatherNow {
  temperatureC: number | null;
  windKmh: number | null;
  boundaryLayerM: number | null;
}

/** Everything the interface and the assistant need, derived from one fetch. */
export interface Insights {
  scale: AqiScale;
  reading: AqiReading;
  /** 0 (clean) to 1 (worst), drives the atmosphere. */
  severity: number;
  now: number;
  timeZone: string;
  utcOffsetSeconds: number;
  /** Hourly concentrations (µg/m³) for the current hour. */
  current: Record<PollutantId, number | null>;
  /** 24-hour mean PM2.5, the basis for dose and cigarette comparisons. */
  pm25DailyMean: number | null;
  cigarettes: number | null;
  /** Hourly index (that hour's concentrations), for the forecast and timing advice. */
  aqiPoints: TimedValue[];
  pm25Points: TimedValue[];
  /** Cleanest and worst two-hour waking windows in the next 24 hours. */
  cleanest: TimeWindow | null;
  worst: TimeWindow | null;
  trend: Trend;
  /** Stagnant-air hours in the next 24 hours. */
  stagnant: number[];
  days: DayRange[];
  weatherNow: WeatherNow | null;
}

const WINDOW_HOURS = 2;

function toPoints(time: readonly number[], values: readonly (number | null)[]): TimedValue[] {
  return time.map((t, i) => ({ time: t, value: values[i] ?? null }));
}

export function deriveInsights(air: AirData, scaleId: ScaleId): Insights | null {
  const scale = SCALES[scaleId];
  const { series, currentIndex, currentTime: now, utcOffsetSeconds } = air;
  const reading = readingAt(scale, series, currentIndex);
  if (!reading) return null;

  const aqiPoints = toPoints(series.time, aqiSeries(scale, series, 'hourly'));
  const pm25Points = toPoints(series.time, series.values.pm2_5);
  const pm25DailyMean = trailingMean(series.values.pm2_5, currentIndex, 24);

  const current = Object.fromEntries(
    POLLUTANT_IDS.map((id) => [id, series.values[id][currentIndex] ?? null]),
  ) as Record<PollutantId, number | null>;

  const searchRange = {
    from: now,
    to: now + 24 * HOUR,
    hours: WINDOW_HOURS,
    isEligible: (time: number) => isWakingHour(time, utcOffsetSeconds),
  };

  const weather = air.weather;
  const weatherIndex = weather ? weather.time.findIndex((t) => t === now) : -1;
  const weatherNow =
    weather && weatherIndex >= 0
      ? {
          temperatureC: weather.temperatureC[weatherIndex] ?? null,
          windKmh: weather.windKmh[weatherIndex] ?? null,
          boundaryLayerM: weather.boundaryLayerM[weatherIndex] ?? null,
        }
      : null;

  return {
    scale,
    reading,
    severity: severityOf(scale, reading.aqi),
    now,
    timeZone: air.timeZone,
    utcOffsetSeconds,
    current,
    pm25DailyMean,
    cigarettes: pm25DailyMean === null ? null : cigarettesPerDay(pm25DailyMean),
    aqiPoints,
    pm25Points,
    cleanest: findWindow(aqiPoints, { ...searchRange, pick: 'cleanest' }),
    worst: findWindow(aqiPoints, { ...searchRange, pick: 'worst' }),
    trend: trendOf(aqiPoints, now),
    stagnant: weather ? stagnantHours(weather, now, now + 24 * HOUR) : [],
    days: dailyRanges(
      aqiPoints.filter((p) => p.time >= now - ((now + utcOffsetSeconds) % 86_400)),
      utcOffsetSeconds,
    ),
    weatherNow,
  };
}
