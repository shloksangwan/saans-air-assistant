import type { Household } from '../../../shared/household.js';
import type { TimeWindow } from '../forecast.js';
import type { SeverityLevel } from '../aqi/scales.js';

export type ActionKind = 'routine' | 'indoor' | 'sustainable';
export type ImpactKind = 'exposure' | 'emissions' | 'safety' | 'health';

export interface Impact {
  kind: ImpactKind;
  /** Short, quantified result, e.g. "54% less PM2.5 while asleep". */
  headline: string;
  /** How the number was worked out, in plain words. */
  basis: string;
  /** PM2.5 kept out of the household's lungs today, in µg (when quantifiable). */
  avoidedUg?: number;
  /** CO₂ saved per year, in kg (when quantifiable). */
  co2KgPerYear?: number;
}

export interface Action {
  /** Stable id, also used by the language model to rank actions. */
  id: string;
  kind: ActionKind;
  title: string;
  detail: string;
  /** Who the action is for, when it is not the whole household. */
  audience?: string;
  /** When it applies (unix seconds); used to order the day's routine. */
  time?: number;
  timeLabel?: string;
  impact: Impact;
  /** 0–100. Higher means more important for this household today. */
  priority: number;
}

export interface Plan {
  headline: string;
  summary: string;
  routine: Action[];
  indoor: Action[];
  sustainable: Action[];
  totals: { avoidedUg: number; co2KgPerYear: number };
}

/** Facts every rule can read. Built once per plan from the insights and the household. */
export interface RuleContext {
  household: Household;
  place: string;
  countryCode: string | undefined;
  level: SeverityLevel;
  aqi: number;
  categoryLabel: string;
  now: number;
  timeZone: string;
  utcOffsetSeconds: number;
  /** PM2.5 right now and as a 24-hour mean, µg/m³. */
  pm25Now: number;
  pm25Day: number;
  cleanest: TimeWindow | null;
  cleanestPm25: number | null;
  worst: TimeWindow | null;
  worstPm25: number | null;
  /** Next 7 am local time and the PM2.5 forecast for it. */
  morning: { time: number; pm25: number | null };
  stagnantTonight: boolean;
  members: number;
  sensitive: boolean;
  hour: (unixSeconds: number) => string;
  window: (window: TimeWindow) => string;
}

export type Rule = (context: RuleContext) => Action | null;
