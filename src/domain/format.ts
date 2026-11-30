import type { TimeWindow } from './forecast.js';
import type { Coordinates } from './types.js';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-IN', { timeZone, ...options });
    formatterCache.set(key, cached);
  }
  return cached;
}

/** "3 pm", "11 am": hour only, in the place's own time zone. */
export function formatHour(unixSeconds: number, timeZone: string): string {
  return formatter(timeZone, { hour: 'numeric', hour12: true })
    .format(unixSeconds * 1000)
    .replace(/\s/g, ' ')
    .toLowerCase();
}

/** "4:30 am" */
export function formatClock(unixSeconds: number, timeZone: string): string {
  return formatter(timeZone, { hour: 'numeric', minute: '2-digit', hour12: true })
    .format(unixSeconds * 1000)
    .toLowerCase();
}

/** "Mon 30 Nov" */
export function formatDay(unixSeconds: number, timeZone: string): string {
  return formatter(timeZone, { weekday: 'short', day: 'numeric', month: 'short' }).format(
    unixSeconds * 1000,
  );
}

/** "Monday" */
export function formatWeekday(unixSeconds: number, timeZone: string): string {
  return formatter(timeZone, { weekday: 'long' }).format(unixSeconds * 1000);
}

/** "2–5 pm", or "11 am–1 pm" when the window crosses noon. */
export function formatWindow(window: TimeWindow, timeZone: string): string {
  const start = formatHour(window.start, timeZone);
  const end = formatHour(window.end, timeZone);
  const [startHour, startPeriod] = start.split('\u202f');
  const endPeriod = end.split('\u202f')[1];
  return startPeriod && startPeriod === endPeriod ? `${startHour}–${end}` : `${start}–${end}`;
}

/** Rounds to a sensible number of significant figures for prose. */
export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '–';
  const abs = Math.abs(value);
  if (abs >= 100) return Math.round(value).toLocaleString('en-IN');
  if (abs >= 10) return value.toFixed(0);
  if (abs >= 1) return value.toFixed(1).replace(/\.0$/, '');
  if (abs === 0) return '0';
  return value.toPrecision(1);
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

/** "28.61°N, 77.21°E" */
export function formatCoordinates({ latitude, longitude }: Coordinates): string {
  const lat = `${Math.abs(latitude).toFixed(2)}°${latitude >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(longitude).toFixed(2)}°${longitude >= 0 ? 'E' : 'W'}`;
  return `${lat}, ${lon}`;
}

/** "just now", "6 min ago", "2 h ago" */
export function formatAge(fromMs: number, nowMs: number): string {
  const minutes = Math.max(0, Math.round((nowMs - fromMs) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}
