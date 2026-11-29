import type { Household } from '../../../shared/household.js';
import type { SeverityLevel } from '../aqi/scales.js';
import { formatAmount } from '../format.js';
import type { Insights } from '../insights.js';
import { buildRuleContext, type PlaceInfo } from './context.js';
import { INDOOR_RULES } from './indoor.js';
import { ROUTINE_RULES } from './routine.js';
import { SUSTAINABLE_RULES } from './sustainable.js';
import type { Action, Plan, Rule, RuleContext } from './types.js';

/** How many actions each section shows, so the plan stays readable. */
export const PLAN_LIMITS = { routine: 6, indoor: 5, sustainable: 4 } as const;

/** What to do, by severity. The band name comes from the scale in use, so wording always matches. */
const HEADLINE_ADVICE: Readonly<Record<SeverityLevel, string>> = {
  0: 'A good day to open the windows.',
  1: 'Most plans can go ahead.',
  2: 'Sensitive lungs should take it easy.',
  3: 'Shorten time outdoors.',
  4: 'Keep the household indoors where you can.',
  5: 'Stay in, seal up and filter the air.',
};

function headline(context: RuleContext): string {
  return `${context.categoryLabel} air in ${context.place}. ${HEADLINE_ADVICE[context.level]}`;
}

function runRules(rules: readonly Rule[], context: RuleContext, limit: number): Action[] {
  return rules
    .map((rule) => rule(context))
    .filter((action): action is Action => action !== null)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, limit);
}

function byTime(a: Action, b: Action): number {
  return (a.time ?? Number.MAX_SAFE_INTEGER) - (b.time ?? Number.MAX_SAFE_INTEGER);
}

function buildSummary(context: RuleContext, insights: Insights): string {
  const parts: string[] = [];
  if (insights.cigarettes !== null && insights.cigarettes >= 0.5) {
    parts.push(
      `Breathing this air for a whole day is like smoking ${formatAmount(insights.cigarettes)} ${insights.cigarettes < 1.5 ? 'cigarette' : 'cigarettes'}.`,
    );
  }
  if (context.cleanest && context.worst && context.worst.mean - context.cleanest.mean >= 10) {
    parts.push(
      `The air is cleanest ${context.window(context.cleanest)} and worst around ${context.hour(context.worst.start)}.`,
    );
  }
  if (context.stagnantTonight && context.level >= 2) {
    parts.push('Still, shallow air tonight will trap smoke close to the ground.');
  }
  if (insights.trend === 'improving') parts.push('The next 24 hours look better than the last.');
  if (insights.trend === 'worsening') parts.push('The next 24 hours look worse than the last.');
  if (context.sensitive && context.level >= 2) {
    const who = [
      context.household.children > 0 ? 'children' : null,
      context.household.elderly > 0 ? 'elders' : null,
      context.household.conditions.length > 0 ? 'health conditions' : null,
    ].filter(Boolean);
    parts.push(`With ${who.join(' and ')} at home, start with the steps marked for them.`);
  }
  return parts.join(' ');
}

function sum(actions: readonly Action[], pick: (action: Action) => number | undefined): number {
  return actions.reduce((total, action) => total + Math.max(0, pick(action) ?? 0), 0);
}

/**
 * The rule-based assistant. Deterministic and offline: every number in the plan
 * comes from here, and the language model only re-ranks and rephrases it.
 */
export function buildPlan(insights: Insights, household: Household, place: PlaceInfo): Plan {
  const context = buildRuleContext(insights, household, place);
  const routine = runRules(ROUTINE_RULES, context, PLAN_LIMITS.routine).sort(byTime);
  const indoor = runRules(INDOOR_RULES, context, PLAN_LIMITS.indoor);
  const sustainable = runRules(SUSTAINABLE_RULES, context, PLAN_LIMITS.sustainable);
  const all = [...routine, ...indoor, ...sustainable];

  return {
    headline: headline(context),
    summary: buildSummary(context, insights),
    routine,
    indoor,
    sustainable,
    totals: {
      avoidedUg: sum(all, (action) => action.impact.avoidedUg),
      co2KgPerYear: sum(all, (action) => action.impact.co2KgPerYear),
    },
  };
}

export function allActions(plan: Plan): Action[] {
  return [...plan.routine, ...plan.indoor, ...plan.sustainable];
}
