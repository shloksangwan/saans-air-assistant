import { HEALTH_GUIDANCE } from './aqi/health.js';
import { formatAmount, formatDay, formatWindow } from './format.js';
import type { Insights } from './insights.js';

/**
 * A short message a resident can paste into a housing-society, school or
 * neighbourhood group. Plain text only, so it works in any chat app.
 */
export function buildCommunityAdvisory(insights: Insights, placeName: string): string {
  const { reading, timeZone, scale } = insights;
  const level = reading.category.level;
  const lines: string[] = [
    `Air update for ${placeName}, ${formatDay(insights.now, timeZone)}`,
    `AQI ${reading.aqi} on the ${scale.name} scale: ${reading.category.label}.`,
  ];

  if (insights.cigarettes !== null && insights.cigarettes >= 1) {
    lines.push(
      `Breathing it all day is like smoking ${formatAmount(insights.cigarettes)} cigarettes.`,
    );
  }
  if (insights.cleanest) {
    lines.push(`Cleanest time today: ${formatWindow(insights.cleanest, timeZone)}.`);
  }

  const asks: string[] = [];
  if (level >= 2) {
    asks.push(
      insights.cleanest
        ? `Keep children’s outdoor play to ${formatWindow(insights.cleanest, timeZone)}, or indoors.`
        : 'Keep children’s outdoor play short, or indoors.',
    );
    asks.push('Elders: skip the dawn walk while the air is heavy.');
  }
  asks.push('No burning of leaves or rubbish. It adds to the smog we all breathe.');
  if (level >= 2)
    asks.push('Share rides for the school run and office, and switch engines off while waiting.');
  if (level >= 3) asks.push('Shut windows in the evening and run purifiers in bedrooms.');
  if (level <= 1) asks.push(HEALTH_GUIDANCE[level].everyone);

  lines.push('', 'Let’s all:', ...asks.map((ask) => `• ${ask}`));
  lines.push('', 'Data: Open-Meteo / Copernicus CAMS, via Saans.');
  return lines.join('\n');
}
