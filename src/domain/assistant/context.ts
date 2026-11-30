import {
  ASSISTANT_LIMITS,
  type AssistantBriefing,
  type AssistantContext,
} from '../../../shared/assistant.js';
import type { Household } from '../../../shared/household.js';
import { clipText } from '../../../shared/text.js';
import { formatClock, formatWindow } from '../format.js';
import { roundTo } from '../math.js';
import type { Insights } from '../insights.js';
import { allActions } from '../recommendations/engine.js';
import type { Action, Plan } from '../recommendations/types.js';

/** Rounds a reading for the prompt; missing or invalid values stay null. */
function round(value: number | null, digits = 0): number | null {
  return value === null || !Number.isFinite(value) ? null : roundTo(value, digits);
}

/** Packs the facts the language model may use into the shared request contract. */
export function toAssistantContext(
  insights: Insights,
  plan: Plan,
  household: Household,
  placeLabel: string,
): AssistantContext {
  const { reading, timeZone } = insights;
  return {
    place: clipText(placeLabel, ASSISTANT_LIMITS.maxPlaceChars),
    scale: insights.scale.id,
    aqi: reading.aqi,
    category: clipText(reading.category.label, ASSISTANT_LIMITS.maxLabelChars),
    dominantPollutant: reading.dominant,
    pm25: round(insights.pm25DailyMean),
    cigarettesPerDay: round(insights.cigarettes, 1),
    localTime: formatClock(insights.now, timeZone),
    cleanestWindow: insights.cleanest ? formatWindow(insights.cleanest, timeZone) : null,
    worstWindow: insights.worst ? formatWindow(insights.worst, timeZone) : null,
    trend: insights.trend,
    stagnantAir: insights.stagnant.length > 0,
    temperatureC: round(insights.weatherNow?.temperatureC ?? null),
    windKmh: round(insights.weatherNow?.windKmh ?? null),
    household,
    actions: allActions(plan)
      .slice(0, ASSISTANT_LIMITS.maxActions)
      .map((action) => ({
        id: action.id,
        title: clipText(action.title, ASSISTANT_LIMITS.maxActionTitleChars),
        impact: clipText(action.impact.headline, ASSISTANT_LIMITS.maxActionImpactChars),
      })),
  };
}

/** The model's ranking applied to the plan: known ids only, in the model's order. */
export function prioritizedActions(plan: Plan, briefing: AssistantBriefing, limit = 3): Action[] {
  const byId = new Map(allActions(plan).map((action) => [action.id, action]));
  const picked: Action[] = [];
  for (const id of briefing.priorityIds) {
    const action = byId.get(id);
    if (action && !picked.includes(action)) picked.push(action);
    if (picked.length === limit) break;
  }
  return picked;
}

/** Without the model, the top priorities come straight from the rule engine's scores. */
export function topActions(plan: Plan, limit = 3): Action[] {
  return allActions(plan)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, limit);
}
