import type { Household } from '../../../shared/household.js';
import { HOUR, localHour, meanBetween, valueAt } from '../forecast.js';
import { formatHour, formatWindow } from '../format.js';
import type { Insights } from '../insights.js';
import type { RuleContext } from './types.js';

/** Unix time of the next occurrence of `hour` o'clock local time, after `now`. */
export function nextLocalHour(now: number, utcOffsetSeconds: number, hour: number): number {
  const currentHour = localHour(now, utcOffsetSeconds);
  const hoursAhead = (hour - currentHour + 24) % 24 || 24;
  const startOfHour = now - ((now + utcOffsetSeconds) % HOUR);
  return startOfHour + hoursAhead * HOUR;
}

export interface PlaceInfo {
  name: string;
  countryCode?: string;
}

export function buildRuleContext(
  insights: Insights,
  household: Household,
  place: PlaceInfo,
): RuleContext {
  const { reading, now, timeZone, utcOffsetSeconds, pm25Points, cleanest, worst } = insights;
  const pm25Now = insights.current.pm2_5 ?? insights.pm25DailyMean ?? 0;
  const pm25Day = insights.pm25DailyMean ?? pm25Now;
  const morningTime = nextLocalHour(now, utcOffsetSeconds, 7);

  // "Tonight" is the evening in progress after 6 pm, otherwise the coming one (6 pm to 6 am).
  const upcomingEvening = nextLocalHour(now, utcOffsetSeconds, 18);
  const eveningStart =
    localHour(now, utcOffsetSeconds) >= 18 ? upcomingEvening - 24 * HOUR : upcomingEvening;
  const stagnantTonight = insights.stagnant.some(
    (time) => time >= eveningStart && time < eveningStart + 12 * HOUR,
  );

  return {
    household,
    place: place.name,
    countryCode: place.countryCode,
    level: reading.category.level,
    aqi: reading.aqi,
    categoryLabel: reading.category.label,
    now,
    timeZone,
    utcOffsetSeconds,
    pm25Now,
    pm25Day,
    cleanest,
    cleanestPm25: cleanest ? meanBetween(pm25Points, cleanest.start, cleanest.end) : null,
    worst,
    worstPm25: worst ? meanBetween(pm25Points, worst.start, worst.end) : null,
    morning: { time: morningTime, pm25: valueAt(pm25Points, morningTime) },
    stagnantTonight,
    members: household.adults + household.children + household.elderly,
    sensitive: household.children > 0 || household.elderly > 0 || household.conditions.length > 0,
    hour: (time) => formatHour(time, timeZone),
    window: (window) => formatWindow(window, timeZone),
  };
}
